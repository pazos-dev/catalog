import { describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import {
  assertCatalogName,
  Catalog,
  PostgresConstraintError,
} from "../../src/postgres/index.js";
import { pgConnectionString } from "./postgresHarness.js";

/** Un sufijo propio: el catálogo de esta suite no se repite entre corridas. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

/** Un catálogo con sus cuatro esquemas creados, listo para escribir. */
const openCatalog = async (label: string): Promise<Catalog> => {
  const catalog = Catalog.open({
    connectionString: pgConnectionString(),
    catalogName: assertCatalogName(
      `catalog_test_concurrente_${label}_${suffix()}`,
    ),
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

/**
 * Una barrera de dos: las dos ramas escriben antes de mirar lo del otro.
 *
 * Sin ella la prueba sería una carrera: una rama podría terminar entera antes de que la
 * otra empiece y no probaría nada sobre dos transacciones a la vez.
 */
const twoWayBarrier = (): (() => Promise<void>) => {
  const waiting: (() => void)[] = [];

  return async (): Promise<void> => {
    const arrived = new Promise<void>((resolve) => {
      waiting.push(resolve);
    });

    if (waiting.length === 2) {
      for (const resolve of waiting) {
        resolve();
      }
    }

    await arrived;
  };
};

describe("Dos transacciones concurrentes del mismo catálogo", () => {
  it("corren en clientes distintos y no ven lo que la otra no commiteó", async () => {
    const catalog = await openCatalog("manos");
    const arrive = twoWayBarrier();

    /** Escribe su atributo, espera a la otra rama y se mira a sí misma. */
    const race = async (
      id: string,
      name: string,
    ): Promise<{ pid: number; seesOther: boolean }> => {
      const other = id === "a-uno" ? "a-dos" : "a-uno";

      return catalog.transaction(async () => {
        await catalog.attributes().save(new Attribute(id, name));

        const { rows } = await catalog.session.query<{ pid: number }>(
          "select pg_backend_pid() as pid",
        );
        const pid = rows[0]?.pid ?? 0;

        await arrive();

        return {
          pid,
          seesOther: (await catalog.attributes().findById(other)) !== null,
        };
      });
    };

    try {
      const [first, second] = await Promise.all([
        race("a-uno", "Uno"),
        race("a-dos", "Dos"),
      ]);

      // Cada transacción tomó su propia conexión del pool: no comparten cliente.
      expect(first.pid).not.toBe(second.pid);

      // Lo no commiteado de una no existe para la otra, aunque corran a la vez.
      expect(first.seesOther).toBe(false);
      expect(second.seesOther).toBe(false);

      // Y las dos escrituras quedaron guardadas.
      expect(await catalog.attributes().findById("a-uno")).not.toBeNull();
      expect(await catalog.attributes().findById("a-dos")).not.toBeNull();
    } finally {
      await dropCatalog(catalog);
      await catalog.close();
    }
  });

  it("devuelve las conexiones al pool después de una transacción fallida", async () => {
    const catalog = await openCatalog("fallida");

    try {
      await expect(
        catalog.transaction(async () => {
          await catalog.attributes().save(new Attribute("a-uno", "Uno"));
          throw new Error("corta");
        }),
      ).rejects.toThrow("corta");

      expect(catalog.pool.totalCount).toBe(catalog.pool.idleCount);
    } finally {
      await dropCatalog(catalog);
      await catalog.close();
    }
  });

  it("devuelve las conexiones al pool después de un rechazo traducido", async () => {
    const catalog = await openCatalog("traducido");

    try {
      // La categoría declara un atributo que nadie guardó: la clave foránea lo rechaza y
      // el adaptador lo nombra.
      await expect(
        catalog
          .categories()
          .save(new Category("cat-ropa", "Ropa", ["a-marca"])),
      ).rejects.toBeInstanceOf(PostgresConstraintError);

      expect(catalog.pool.totalCount).toBe(catalog.pool.idleCount);
    } finally {
      await dropCatalog(catalog);
      await catalog.close();
    }
  });
});
