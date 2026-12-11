import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  assertCatalogName,
  assertSchemaName,
  MAX_CATALOG_NAME_LENGTH,
  Postgres,
  PostgresSchemaMismatchError,
  schemaNamesOf,
} from "../../src/postgres/index.js";
import { rejectionOf } from "./codeOf.js";
import {
  openHarness,
  pgConnectionString,
  type PostgresHarness,
} from "./postgresHarness.js";

/** Un sufijo propio: los nombres de estos rechazos no se repiten entre corridas. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

describe("createSchema", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("guards");
    // La marca prueba que un rechazo no borró ni recreó los esquemas del pool: cae en
    // el primero del search_path y se lee por el mismo search_path.
    await harness.pool.query("create table guard_marker (id int)");
  });

  afterAll(async () => {
    await harness.close();
  });

  /** ¿Existe la tabla marcadora en el catálogo al que apunta el pool? */
  const markerExists = async (): Promise<boolean> => {
    const { rows } = await harness.pool.query<{ exists: boolean }>(
      "select to_regclass('guard_marker') is not null as exists",
    );

    return rows[0]?.exists ?? false;
  };

  /** ¿Existe ese esquema en el servidor? */
  const schemaExists = async (name: string): Promise<boolean> => {
    const { rows } = await harness.pool.query<{ exists: boolean }>(
      "select exists (select 1 from pg_namespace where nspname = $1) as exists",
      [name],
    );

    return rows[0]?.exists ?? false;
  };

  /** ¿Existe alguno de los cuatro esquemas de ese catálogo? */
  const anySchemaExists = async (catalogName: string): Promise<boolean> => {
    const existing = await Promise.all(
      schemaNamesOf(catalogName).map(schemaExists),
    );

    return existing.some(Boolean);
  };

  it("rechaza public sin tocar nada", async () => {
    // El nombre lo elige el llamador: es un argumento inválido, no una falla del
    // almacén, así que la clase es de JavaScript (S18).
    const error = await rejectionOf(
      Postgres.createSchema(harness.pool, "public"),
    );

    expect(error).toBeInstanceOf(RangeError);
    expect((error as Error).message).toMatch(/public/);
    expect(await schemaExists("public")).toBe(true);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza pg_catalog aunque se pida la confirmación explícita", async () => {
    const error = await rejectionOf(
      Postgres.createSchema(harness.pool, "pg_catalog", {
        confirmDestructiveReset: true,
      }),
    );

    expect(error).toBeInstanceOf(RangeError);
    expect((error as Error).message).toMatch(/sistema/);

    expect(await schemaExists("pg_catalog")).toBe(true);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza un catálogo que no lleva el prefijo de prueba", async () => {
    const name = assertCatalogName(`guard_sin_prefijo_${suffix()}`);
    const error = await rejectionOf(Postgres.createSchema(harness.pool, name));

    expect(error).toBeInstanceOf(RangeError);
    expect((error as Error).message).toMatch(/no parece de prueba/);

    expect(await anySchemaExists(name)).toBe(false);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza antes de borrar cuando el pool apunta a otro catálogo", async () => {
    const name = assertCatalogName(`catalog_test_guard_otro_${suffix()}`);

    // El pool resuelve el catálogo del harness, no el que se pide reiniciar: es una
    // configuración que no coincide, no un argumento inválido (S18).
    const error = await rejectionOf(Postgres.createSchema(harness.pool, name));

    expect(error).toBeInstanceOf(PostgresSchemaMismatchError);
    expect((error as { code?: string }).code).toBe("POSTGRES_SCHEMA_MISMATCH");
    expect((error as Error).message).toMatch(/el pool resuelve/);

    // No se creó ninguno de los cuatro, y el catálogo del pool sigue con su tabla: el
    // drop no corrió.
    expect(await anySchemaExists(name)).toBe(false);
    expect(await markerExists()).toBe(true);
  });

  it("permite un nombre ajeno sólo con confirmación explícita", async () => {
    const name = assertCatalogName(`catalog_confirm_${suffix()}`);
    const schemas = schemaNamesOf(name);
    const pool = new Pool({
      connectionString: pgConnectionString(),
      options: `-c search_path=${schemas.join(",")}`,
      max: 1,
    });

    try {
      const created = await Postgres.createSchema(pool, name, {
        confirmDestructiveReset: true,
      });

      expect(created).toEqual(schemas);

      for (const schema of schemas) {
        expect(await schemaExists(schema)).toBe(true);
      }
    } finally {
      await pool.end();
      await harness.pool.query(
        `drop schema if exists ${schemas.join(", ")} cascade`,
      );
    }
  });
});

describe("assertCatalogName", () => {
  it("acepta un nombre base y lo devuelve", () => {
    expect(assertCatalogName("catalog_test_articulos")).toBe(
      "catalog_test_articulos",
    );
  });

  it("acepta el nombre base más largo que todavía deja lugar al sufijo", () => {
    const name = "c".repeat(MAX_CATALOG_NAME_LENGTH);

    expect(assertCatalogName(name)).toBe(name);
  });

  it("rechaza un nombre base que no deja lugar a los sufijos de dominio", () => {
    const name = "c".repeat(MAX_CATALOG_NAME_LENGTH + 1);

    expect(() => assertCatalogName(name)).toThrow(RangeError);
    expect(() => assertCatalogName(name)).toThrow(/se cortaría/);
  });

  it("hereda las guardas de assertSchemaName", () => {
    expect(() => assertCatalogName("public")).toThrow(/sistema/);
    expect(() => assertCatalogName("catalog; drop schema public")).toThrow(
      /inválido/,
    );
  });
});

describe("assertSchemaName", () => {
  it("acepta un nombre de prueba y lo devuelve", () => {
    expect(assertSchemaName("catalog_test_articulos")).toBe(
      "catalog_test_articulos",
    );
  });

  it.each(["public", "pg_catalog", "information_schema", "pg_temp_3"])(
    "rechaza el nombre reservado %s",
    (name) => {
      expect(() => assertSchemaName(name)).toThrow(RangeError);
      expect(() => assertSchemaName(name)).toThrow(/sistema|reservado/);
    },
  );

  it("rechaza un nombre que no es un identificador simple", () => {
    expect(() => assertSchemaName("catalog; drop schema public")).toThrow(
      RangeError,
    );
    expect(() => assertSchemaName("catalog; drop schema public")).toThrow(
      /inválido/,
    );
  });
});
