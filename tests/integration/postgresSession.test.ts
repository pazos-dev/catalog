import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type ArticleRepository from "../../src/core/domain/article/articleRepository.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import type AttributeRepository from "../../src/core/domain/attribute/attributeRepository.js";
import Category from "../../src/core/domain/category/category.js";
import type CategoryRepository from "../../src/core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../../src/core/domain/compatibility/compatibilityRepository.js";
import PostgresArticleRepository from "../../src/postgres/articles/repository.js";
import PostgresAttributeRepository from "../../src/postgres/attributes/repository.js";
import PostgresCategoryRepository from "../../src/postgres/categories/repository.js";
import PostgresCompatibilityRepository from "../../src/postgres/compatibilities/repository.js";
import { catalogSchemasOf } from "../../src/postgres/index.js";
import PostgresSession, {
  type SqlSession,
} from "../../src/postgres/session.js";
import { rejectionOf } from "./codeOf.js";
import {
  openHarness,
  pgConnectionString,
  type PostgresHarness,
} from "./postgresHarness.js";

const brand = new Attribute("a-marca", "Marca");

/** Los cuatro puertos de un catálogo, todos sobre la misma sesión. */
const portsOf = (
  session: SqlSession,
  catalogName: string,
): {
  readonly articles: ArticleRepository;
  readonly attributes: AttributeRepository;
  readonly categories: CategoryRepository;
  readonly compatibilities: CompatibilityRepository;
} => {
  const schemas = catalogSchemasOf(catalogName);

  return {
    articles: new PostgresArticleRepository(session, schemas),
    attributes: new PostgresAttributeRepository(session, schemas),
    categories: new PostgresCategoryRepository(session, schemas),
    compatibilities: new PostgresCompatibilityRepository(session, schemas),
  };
};

/** El backend que atiende la consulta: dos consultas con el mismo pid son la misma conexión. */
const backendOf = async (session: SqlSession): Promise<number> => {
  const { rows } = await session.query<{ pid: number }>(
    "select pg_backend_pid() as pid",
  );

  return rows[0]?.pid ?? 0;
};

/** La transacción que el servidor le asignó a la sentencia, en su forma estable. */
const transactionOf = async (session: SqlSession): Promise<string> => {
  const { rows } = await session.query<{ xid: string }>(
    "select pg_current_xact_id()::text as xid",
  );

  return rows[0]?.xid ?? "";
};

/**
 * El mismo pool, contando los `begin` que piden sus conexiones.
 *
 * Es la única forma de ver desde afuera que una transacción anidada no abre otra: un
 * segundo `begin` no falla, sólo avisa que ya hay una transacción en curso.
 */
const countingPool = (pool: Pool, counter: { begins: number }): Pool =>
  new Proxy(pool, {
    get(target, property, receiver) {
      if (property !== "connect") {
        const value: unknown = Reflect.get(target, property, receiver);

        return typeof value === "function" ? value.bind(target) : value;
      }

      return async () => {
        const client = await target.connect();

        return new Proxy(client, {
          get(connection, name, connectionReceiver) {
            const value: unknown = Reflect.get(
              connection,
              name,
              connectionReceiver,
            );

            if (name !== "query" || typeof value !== "function") {
              return typeof value === "function"
                ? value.bind(connection)
                : value;
            }

            return (text: unknown, ...rest: unknown[]) => {
              if (typeof text === "string" && /^begin\b/i.test(text.trim())) {
                counter.begins += 1;
              }

              return (value as (...args: unknown[]) => unknown).call(
                connection,
                text,
                ...rest,
              );
            };
          },
        });
      };
    },
  });

describe("sesión de PostgreSQL", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("session");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.attributes.save(brand);
  });

  it("guarda las dos escrituras de una transacción cuando commitea", async () => {
    const session = new PostgresSession(harness.pool);
    const ports = portsOf(session, harness.catalogName);

    await session.transaction(async () => {
      await ports.attributes.save(new Attribute("a-color", "Color"));
      await ports.categories.save(new Category("cat-1", "Ropa", ["a-marca"]));
    });

    expect(await harness.attributes.findById("a-color")).not.toBeNull();
    expect(await harness.categories.findById("cat-1")).not.toBeNull();
  });

  it("no deja nada guardado cuando la transacción falla", async () => {
    const session = new PostgresSession(harness.pool);
    const ports = portsOf(session, harness.catalogName);

    await expect(
      session.transaction(async () => {
        await ports.attributes.save(new Attribute("a-color", "Color"));
        await ports.categories.save(new Category("cat-1", "Ropa", ["a-marca"]));

        throw new Error("falla de prueba");
      }),
    ).rejects.toThrow("falla de prueba");

    expect(await harness.attributes.findById("a-color")).toBeNull();
    expect(await harness.categories.findById("cat-1")).toBeNull();
  });

  it("une la transacción anidada a la de afuera, sin abrir otra", async () => {
    const counter = { begins: 0 };
    const session = new PostgresSession(countingPool(harness.pool, counter));
    let outer = 0;
    let inner = 0;

    await session.transaction(async () => {
      outer = await backendOf(session);

      await session.transaction(async () => {
        inner = await backendOf(session);
      });
    });

    expect(inner).toBe(outer);
    expect(counter.begins).toBe(1);
  });

  it("no muestra lo que la otra sesión todavía no commiteó", async () => {
    const writer = new PostgresSession(harness.pool);
    const reader = new PostgresSession(harness.pool);

    await writer.transaction(async () => {
      await portsOf(writer, harness.catalogName).attributes.save(
        new Attribute("a-color", "Color"),
      );

      // La otra sesión tiene su propia conexión: la fila todavía no existe para ella.
      expect(
        await portsOf(reader, harness.catalogName).attributes.findById(
          "a-color",
        ),
      ).toBeNull();
    });

    expect(
      await portsOf(reader, harness.catalogName).attributes.findById("a-color"),
    ).not.toBeNull();
  });

  it("consulta fuera de una transacción en una transacción corta propia", async () => {
    const session = new PostgresSession(harness.pool);

    const first = await transactionOf(session);
    const second = await transactionOf(session);

    // Cada consulta suelta abre y cierra su transacción: sin `begin` previo, dos
    // sentencias no comparten transacción.
    expect(first).not.toBe("");
    expect(second).not.toBe(first);
    expect(session.inTransaction).toBe(false);
  });

  it("resuelve las tablas del catálogo aunque el pool resuelva public", async () => {
    await harness.categories.save(new Category("cat-1", "Ropa", ["a-marca"]));
    const pool = new Pool({
      connectionString: pgConnectionString(),
      options: "-c search_path=public",
      max: 2,
    });

    try {
      const session = new PostgresSession(pool, {
        searchPath: harness.schemas,
      });

      // Los nombres sin calificar resuelven al catálogo, no a `public`.
      const { rows } = await session.query<{ name: string }>(
        "select name from categories where id = $1",
        ["cat-1"],
      );

      expect(rows[0]?.name).toBe("Ropa");
      expect(await searchPathOf(session)).toBe(harness.schemas.join(", "));

      // Control: la misma consulta sin el `search_path` de la sesión no resuelve.
      const plain = new PostgresSession(pool);
      const error = await rejectionOf(
        plain.query("select name from categories where id = $1", ["cat-1"]),
      );

      expect((error as { code?: string }).code).toBe("42P01");
    } finally {
      await pool.end();
    }
  });

  it("no deja el search_path pegado a la conexión que vuelve al pool", async () => {
    // Una sola conexión: la consulta posterior tiene que caer en la misma.
    const pool = new Pool({
      connectionString: pgConnectionString(),
      options: "-c search_path=public",
      max: 1,
    });

    try {
      const session = new PostgresSession(pool, {
        searchPath: harness.schemas,
      });

      expect(await searchPathOf(session)).toBe(harness.schemas.join(", "));

      // Otra sesión, sin `searchPath`, sobre la misma conexión ya devuelta al pool.
      const plain = new PostgresSession(pool);

      expect(await searchPathOf(plain)).toBe("public");
    } finally {
      await pool.end();
    }
  });

  it("abre la transacción de una foto en repeatable read y de sólo lectura", async () => {
    const session = new PostgresSession(harness.pool);

    const settings = await session.snapshot(async () => {
      const { rows } = await session.query<{
        isolation: string;
        read_only: string;
      }>(
        `select current_setting('transaction_isolation') as isolation,
                current_setting('transaction_read_only') as read_only`,
      );

      return rows[0];
    });

    expect(settings?.isolation).toBe("repeatable read");
    expect(settings?.read_only).toBe("on");
  });

  it("rechaza una escritura en una transacción de sólo lectura", async () => {
    const session = new PostgresSession(harness.pool);

    const error = await rejectionOf(
      session.transaction(
        async () => {
          await session.query(
            "insert into attributes (id, name, creates_variant) values ($1, $2, false)",
            ["a-color", "Color"],
          );
        },
        { readOnly: true },
      ),
    );

    expect((error as { code?: string }).code).toBe("25006");
    expect(await harness.attributes.findById("a-color")).toBeNull();
  });
});

/** El `search_path` que ve la consulta, dentro de la transacción de la sesión. */
const searchPathOf = async (session: SqlSession): Promise<string> => {
  const { rows } = await session.query<{ search_path: string }>(
    "select current_setting('search_path') as search_path",
  );

  return rows[0]?.search_path ?? "";
};
