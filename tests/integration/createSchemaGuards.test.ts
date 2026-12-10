import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { assertSchemaName, Postgres } from "../../src/postgres/index.js";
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
    // La marca prueba que un rechazo no borró ni recreó el esquema del pool.
    await harness.pool.query("create table guard_marker (id int)");
  });

  afterAll(async () => {
    await harness.close();
  });

  /** ¿Existe la tabla marcadora en el esquema al que apunta el pool? */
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

  it("rechaza public sin tocar nada", async () => {
    await expect(Postgres.createSchema(harness.pool, "public")).rejects.toThrow(
      /public/,
    );

    expect(await schemaExists("public")).toBe(true);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza pg_catalog aunque se pida la confirmación explícita", async () => {
    await expect(
      Postgres.createSchema(harness.pool, "pg_catalog", {
        confirmDestructiveReset: true,
      }),
    ).rejects.toThrow(/sistema/);

    expect(await schemaExists("pg_catalog")).toBe(true);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza un esquema que no lleva el prefijo de prueba", async () => {
    const name = assertSchemaName(`guard_sin_prefijo_${suffix()}`);

    await expect(Postgres.createSchema(harness.pool, name)).rejects.toThrow(
      /no parece de prueba/,
    );

    expect(await schemaExists(name)).toBe(false);
    expect(await markerExists()).toBe(true);
  });

  it("rechaza antes de borrar cuando el pool apunta a otro esquema", async () => {
    const name = assertSchemaName(`catalog_test_guard_otro_${suffix()}`);

    // El pool resuelve el esquema del harness, no el que se pide reiniciar.
    await expect(Postgres.createSchema(harness.pool, name)).rejects.toThrow(
      /el pool resuelve/,
    );

    // No se creó, y el esquema del pool sigue con su tabla: el drop no corrió.
    expect(await schemaExists(name)).toBe(false);
    expect(await markerExists()).toBe(true);
  });

  it("permite un nombre ajeno sólo con confirmación explícita", async () => {
    const name = assertSchemaName(`catalog_confirm_${suffix()}`);
    const pool = new Pool({
      connectionString: pgConnectionString(),
      options: `-c search_path=${name}`,
      max: 1,
    });

    try {
      await Postgres.createSchema(pool, name, {
        confirmDestructiveReset: true,
      });

      expect(await schemaExists(name)).toBe(true);
    } finally {
      await pool.end();
      await harness.pool.query(`drop schema if exists ${name} cascade`);
    }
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
      expect(() => assertSchemaName(name)).toThrow(/sistema|reservado/);
    },
  );

  it("rechaza un nombre que no es un identificador simple", () => {
    expect(() => assertSchemaName("catalog; drop schema public")).toThrow(
      /inválido/,
    );
  });
});
