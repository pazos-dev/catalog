import { describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import {
  assertCatalogName,
  Catalog,
  catalogSearchPath,
  PostgresSession,
  schemaNamesOf,
} from "../../src/postgres/index.js";
import { pgConnectionString } from "./postgresHarness.js";

/** Un sufijo propio: los catálogos de esta suite no se repiten entre corridas. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

const nameOf = (label: string): string =>
  assertCatalogName(`catalog_test_host_${label}_${suffix()}`);

/** Un catálogo con sus cuatro esquemas creados, listo para escribir. */
const openCatalog = async (label: string): Promise<Catalog> => {
  const catalog = Catalog.open({
    connectionString: pgConnectionString(),
    catalogName: nameOf(label),
    poolSize: 1,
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

describe("La apertura a la base, en un solo lugar", () => {
  it("abre su propio pool y lo cierra una sola vez", async () => {
    const session = PostgresSession.open({
      connectionString: pgConnectionString(),
      poolSize: 1,
      searchPath: ["public"],
    });

    const { rows } = await session.query<{ one: number }>("select 1 as one");

    expect(rows[0]?.one).toBe(1);

    await session.close();

    // El pool era suyo: después de cerrarlo no hay conexión, y cerrar otra vez no rompe.
    await expect(session.query("select 1")).rejects.toThrow(
      /after calling end/,
    );
    await session.close();
  });

  it("no cierra el pool que no abrió", async () => {
    const owner = await openCatalog("prestada");
    const session = new PostgresSession(owner.pool, {
      searchPath: schemaNamesOf(owner.catalogName),
    });

    try {
      await session.close();

      const { rows } = await owner.pool.query<{ one: number }>(
        "select 1 as one",
      );

      expect(rows[0]?.one).toBe(1);
    } finally {
      await dropCatalog(owner);
      await owner.close();
    }
  });

  it("compone el search_path con los esquemas del catálogo primero", () => {
    expect(catalogSearchPath("catalog_x", ["public", "inventory"])).toEqual([
      ...schemaNamesOf("catalog_x"),
      "public",
      "inventory",
    ]);

    expect(catalogSearchPath("catalog_x")).toEqual(schemaNamesOf("catalog_x"));
  });

  it("sirve una sesión del host a un catálogo, con `public` alcanzable", async () => {
    const catalog = await openCatalog("servido");

    // Lo que haría el host del back: una apertura, un `search_path` con la familia del
    // catálogo y los esquemas del resto del sistema, y la sesión para cada motor (S8).
    const session = PostgresSession.open({
      connectionString: pgConnectionString(),
      poolSize: 2,
      searchPath: catalogSearchPath(catalog.catalogName, ["public"]),
    });
    const shared = Catalog.withSession(session, {
      catalogName: catalog.catalogName,
    });

    const brand = (): Attribute => new Attribute("a-marca", "Marca");

    try {
      await expect(
        session.transaction(async () => {
          await shared.attributes().save(brand());
          throw new Error("corta");
        }),
      ).rejects.toThrow("corta");

      // El rollback es de la transacción del host: la escritura del catálogo se fue.
      expect(await catalog.attributes().findById("a-marca")).toBeNull();

      await session.transaction(async () => {
        await shared.attributes().save(brand());
      });

      expect((await catalog.attributes().findById("a-marca"))?.name).toBe(
        "Marca",
      );

      // El resto del sistema sigue alcanzable por la misma sesión.
      const { rows } = await session.query<{ one: number }>("select 1 as one");

      expect(rows[0]?.one).toBe(1);
    } finally {
      await session.close();
      await dropCatalog(catalog);
      await catalog.close();
    }
  });
});

describe("Dos catálogos en una sola sesión", () => {
  it("guarda los dos en la misma transacción, y el rollback se lleva los dos", async () => {
    const left = await openCatalog("izquierda");
    const right = await openCatalog("derecha");
    // La sesión del host resuelve los esquemas de la izquierda y nada más. Si una
    // sentencia no nombrara su esquema, la escritura de la derecha caería en la tabla
    // de la izquierda: es el límite que tenía compartir una sesión.
    const session = PostgresSession.open({
      connectionString: pgConnectionString(),
      poolSize: 2,
      searchPath: schemaNamesOf(left.catalogName),
    });
    const first = Catalog.withSession(session, {
      catalogName: left.catalogName,
    });
    const second = Catalog.withSession(session, {
      catalogName: right.catalogName,
    });
    const brandOf = (name: string): Attribute => new Attribute("a-marca", name);
    const leftBrand = () => brandOf("Marca de la izquierda");
    const rightBrand = () => brandOf("Marca de la derecha");

    try {
      await expect(
        session.transaction(async () => {
          await first.attributes().save(leftBrand());
          await second.attributes().save(rightBrand());

          throw new Error("corta");
        }),
      ).rejects.toThrow("corta");

      // El rollback es de la transacción del host: se fueron las dos escrituras.
      expect(await left.attributes().findById("a-marca")).toBeNull();
      expect(await right.attributes().findById("a-marca")).toBeNull();

      await session.transaction(async () => {
        await first.attributes().save(leftBrand());
        await second.attributes().save(rightBrand());
      });

      // Cada catálogo lee lo suyo por su propia conexión: el mismo id guarda el nombre
      // de cada uno, y ninguno pisó la tabla del otro.
      expect((await left.attributes().findById("a-marca"))?.name).toBe(
        "Marca de la izquierda",
      );
      expect((await right.attributes().findById("a-marca"))?.name).toBe(
        "Marca de la derecha",
      );
    } finally {
      await session.close();
      await dropCatalog(left);
      await dropCatalog(right);
      await left.close();
      await right.close();
    }
  });
});
