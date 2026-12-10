import { Pool } from "pg";
import { describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import {
  assertCatalogName,
  Catalog,
  PostgresConstraintError,
  PostgresSession,
  schemaNamesOf,
} from "../../src/postgres/index.js";
import { rejectionOf } from "./codeOf.js";
import { pgConnectionString } from "./postgresHarness.js";

/** Un sufijo propio: el catálogo de esta suite no se repite entre corridas. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

const nameOf = (label: string): string =>
  assertCatalogName(`catalog_test_catalogo_${label}_${suffix()}`);

/** Un catálogo con sus cuatro esquemas creados, listo para escribir. */
const openCatalog = async (label: string): Promise<Catalog> => {
  const catalog = Catalog.open({
    connectionString: pgConnectionString(),
    catalogName: nameOf(label),
    poolSize: 2,
  });

  await catalog.createSchema();

  return catalog;
};

/** Borra los esquemas del catálogo: cada prueba deja la base como la encontró. */
const dropCatalog = async (catalog: Catalog): Promise<void> => {
  await catalog.pool.query(
    `drop schema if exists ${catalog.schemas.join(", ")} cascade`,
  );
};

const brand = (): Attribute => new Attribute("a-marca", "Marca");

const clothing = (): Category => new Category("cat-ropa", "Ropa", ["a-marca"]);

describe("Unidad de trabajo del catálogo", () => {
  it("commitea las escrituras de dos puertos en una sola transacción", async () => {
    const catalog = await openCatalog("commit");

    try {
      await catalog.transaction(async () => {
        await catalog.attributes().save(brand());
        await catalog.categories().save(clothing());
      });

      expect(await catalog.attributes().findById("a-marca")).not.toBeNull();
      expect(await catalog.categories().findById("cat-ropa")).not.toBeNull();
    } finally {
      await dropCatalog(catalog);
      await catalog.close();
    }
  });

  it("no guarda nada cuando la transacción falla", async () => {
    const catalog = await openCatalog("rollback");

    try {
      await expect(
        catalog.transaction(async () => {
          await catalog.attributes().save(brand());
          await catalog.categories().save(clothing());
          throw new Error("corta");
        }),
      ).rejects.toThrow("corta");

      // Las dos escrituras se fueron con el rollback, no sólo la última.
      expect(await catalog.attributes().findById("a-marca")).toBeNull();
      expect(await catalog.categories().findById("cat-ropa")).toBeNull();
    } finally {
      await dropCatalog(catalog);
      await catalog.close();
    }
  });

  it("no cierra el pool que le prestaron", async () => {
    const owner = await openCatalog("prestado");
    const pool = new Pool({ connectionString: pgConnectionString(), max: 1 });

    try {
      const borrowed = Catalog.withPool(pool, {
        catalogName: owner.catalogName,
      });

      await borrowed.close();

      // El pool sigue siendo del llamador: cerrarlo no es de quien lo pidió prestado.
      const { rows } = await pool.query<{ one: number }>("select 1 as one");

      expect(rows[0]?.one).toBe(1);
    } finally {
      await dropCatalog(owner);
      await owner.close();
      await pool.end();
    }
  });

  it("califica las tablas del catálogo aunque el pool resuelva public", async () => {
    const owner = await openCatalog("prestado_public");
    const publicPool = new Pool({
      connectionString: pgConnectionString(),
      // El pool es de otro sistema: resuelve `public` y nada más.
      options: "-c search_path=public",
      max: 1,
    });

    try {
      const borrowed = Catalog.withPool(publicPool, {
        catalogName: owner.catalogName,
      });

      await borrowed.attributes().save(brand());

      // Cada sentencia nombra el esquema del catálogo, así que el `search_path` del pool
      // no decide dónde cae la escritura ni qué lee la lectura.
      expect((await borrowed.attributes().findById("a-marca"))?.name).toBe(
        "Marca",
      );

      // Control: por el nombre sin calificar no hay tabla, porque no quedó nada en
      // `public`.
      const error = await rejectionOf(
        publicPool.query("select * from attributes"),
      );

      expect((error as { code?: string }).code).toBe("42P01");
    } finally {
      await dropCatalog(owner);
      await owner.close();
      await publicPool.end();
    }
  });

  it("cerrar dos veces no hace nada", async () => {
    const catalog = await openCatalog("doble_cierre");

    await dropCatalog(catalog);
    await catalog.close();
    await catalog.close();
  });
});

describe("Catálogo sobre una sesión ajena", () => {
  it("mete las escrituras del catálogo en la transacción de la sesión", async () => {
    const owner = await openCatalog("ajena");
    const session = new PostgresSession(owner.pool, {
      searchPath: schemaNamesOf(owner.catalogName),
    });
    const foreign = Catalog.withSession(session, {
      catalogName: owner.catalogName,
    });

    try {
      // El rollback lo decide la sesión del host: el catálogo se une y no abre otra.
      await expect(
        session.transaction(async () => {
          await foreign.attributes().save(brand());
          throw new Error("corta");
        }),
      ).rejects.toThrow("corta");

      expect(await owner.attributes().findById("a-marca")).toBeNull();

      await session.transaction(async () => {
        await foreign.attributes().save(brand());
        await foreign.categories().save(clothing());
      });

      expect(await owner.categories().findById("cat-ropa")).not.toBeNull();
    } finally {
      await dropCatalog(owner);
      await owner.close();
    }
  });

  it("nombra el rechazo de la clave foránea sin consultar la transacción abortada", async () => {
    const owner = await openCatalog("abortada");
    const session = new PostgresSession(owner.pool, {
      searchPath: schemaNamesOf(owner.catalogName),
    });
    const foreign = Catalog.withSession(session, {
      catalogName: owner.catalogName,
    });

    try {
      // La categoría declara un atributo que nadie guardó. La transacción que falla es
      // del host y queda abortada, así que el diagnóstico no puede consultarla: el
      // rechazo se nombra igual, con el error original como causa.
      const failure = session.transaction(async () => {
        await foreign.categories().save(clothing());
      });

      await expect(failure).rejects.toBeInstanceOf(PostgresConstraintError);
      await expect(failure).rejects.toThrow(/no está guardado/);
    } finally {
      await dropCatalog(owner);
      await owner.close();
    }
  });

  it("no da pool ni reinicia el esquema sobre una sesión que no abrió", async () => {
    const owner = await openCatalog("sin_pool");
    const session = new PostgresSession(owner.pool, {
      searchPath: schemaNamesOf(owner.catalogName),
    });
    const foreign = Catalog.withSession(session, {
      catalogName: owner.catalogName,
    });

    try {
      expect(() => foreign.pool).toThrow(/sesión ajena/);
      await expect(foreign.createSchema()).rejects.toThrow(/sesión ajena/);
    } finally {
      await dropCatalog(owner);
      await owner.close();
    }
  });
});
