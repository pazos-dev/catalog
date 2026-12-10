import type { Pool } from "pg";

import { schemaStatements } from "./schema.js";

/** Un nombre de esquema que se puede interpolar sin comillas ni comodines. */
const VALID_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Crea el esquema del catálogo desde cero: lo borra si existe y lo vuelve a
 * armar entero (S3, S4).
 *
 * No hay migraciones: el esquema no se actualiza, se rehace. Eso sólo es
 * aceptable porque esta base es de prueba y no guarda datos reales; sobre una
 * base con datos, esto borra todo.
 *
 * El esquema tiene que ser el que resuelven las conexiones del `pool`, porque el
 * DDL y los adaptadores trabajan con nombres sin calificar. Si no coinciden, el
 * adaptador escribiría en otro lado sin avisar, así que se comprueba y se falla.
 *
 * @returns el nombre del esquema creado.
 */
export default async function createSchema(
  pool: Pool,
  schemaName: string,
): Promise<string> {
  if (!VALID_NAME.test(schemaName)) {
    throw new Error(
      `nombre de esquema inválido: "${schemaName}". Se espera algo como "catalog_test" (minúsculas, dígitos y guión bajo).`,
    );
  }

  // El nombre ya pasó la validación, así que interpolarlo no abre una inyección:
  // un identificador no se puede pasar como parámetro.
  const client = await pool.connect();

  try {
    await client.query("begin");
    await client.query(`drop schema if exists ${schemaName} cascade`);
    await client.query(`create schema ${schemaName}`);
    // Local a la transacción: el DDL sin calificar cae en el esquema nuevo.
    await client.query(`set local search_path to ${schemaName}`);

    for (const statement of schemaStatements) {
      await client.query(statement);
    }

    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }

  await ensurePoolReadsFrom(pool, schemaName);

  return schemaName;
}

/**
 * Comprueba que las conexiones del `pool` resuelven ese esquema.
 *
 * Se hace después de crearlo porque antes el esquema no existe y `current_schema()`
 * es `null`; y se hace con una conexión cualquiera del pool, que es la que van a
 * usar los adaptadores.
 */
async function ensurePoolReadsFrom(
  pool: Pool,
  schemaName: string,
): Promise<void> {
  const { rows } = await pool.query<{ current_schema: string | null }>(
    "select current_schema()",
  );
  const resolved = rows[0]?.current_schema ?? null;

  if (resolved === schemaName) {
    return;
  }

  throw new Error(
    `el esquema ${schemaName} quedó creado, pero el pool resuelve "${String(resolved)}". ` +
      `Apuntá las conexiones al esquema con search_path, por ejemplo: ` +
      `new Pool({ connectionString, options: "-c search_path=${schemaName}" }).`,
  );
}
