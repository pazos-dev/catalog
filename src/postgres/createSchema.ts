import type { Pool, PoolClient } from "pg";

import { PostgresSchemaMismatchError } from "./postgresErrors.js";
import { schemaStatements } from "./schema.js";

/** Un nombre de esquema que se puede interpolar sin comillas ni comodines. */
const VALID_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/** Esquemas que nunca se tocan: son del sistema o los usa la aplicación. */
const RESERVED_NAMES = new Set(["public", "pg_catalog", "information_schema"]);

/** El prefijo que distingue un esquema de prueba de uno de aplicación. */
const TEST_PREFIX = "catalog_test_";

/** El prefijo de los esquemas internos de PostgreSQL (`pg_temp`, `pg_toast`, …). */
const SYSTEM_PREFIX = "pg_";

export interface CreateSchemaOptions {
  /**
   * Permite borrar un esquema que no lleva el prefijo de prueba. Es la válvula de
   * escape para un nombre elegido a mano; sin ella, sólo se reinician esquemas
   * `catalog_test_*`.
   */
  readonly confirmDestructiveReset?: boolean;
}

/**
 * Valida un nombre de esquema que se va a interpolar en el DDL (S16).
 *
 * Acepta sólo identificadores simples en minúsculas y rechaza los esquemas que
 * nunca son de prueba: `public`, los del sistema y cualquier `pg_*`. Se exporta
 * para que el arranque de las pruebas valide lo mismo antes de armar el
 * `search_path` del pool.
 *
 * Rechaza con `RangeError` y no con un error de infraestructura: el nombre es un
 * argumento del llamador y se juzga antes de tocar la base, así que ninguna parte
 * del almacén falló (S18).
 *
 * @returns el mismo nombre, ya validado.
 */
export const assertSchemaName = (name: string): string => {
  if (!VALID_NAME.test(name)) {
    throw new RangeError(
      `nombre de esquema inválido: "${name}". Se espera algo como "catalog_test_articulos" (minúsculas, dígitos y guión bajo).`,
    );
  }

  if (RESERVED_NAMES.has(name) || name.startsWith(SYSTEM_PREFIX)) {
    throw new RangeError(
      `el esquema "${name}" es del sistema o es "public": createSchema no lo toca. Elegí un esquema de prueba, por ejemplo "catalog_test".`,
    );
  }

  return name;
};

/**
 * Crea el esquema del catálogo desde cero: lo borra si existe y lo vuelve a
 * armar entero (S3, S4).
 *
 * No hay migraciones: el esquema no se actualiza, se rehace. Eso sólo es
 * aceptable porque esta base es de prueba y no guarda datos reales, así que el
 * borrado destructivo se limita a los esquemas `catalog_test_*`; para cualquier
 * otro nombre hace falta `confirmDestructiveReset` (S16). `public` y los esquemas
 * del sistema se rechazan siempre.
 *
 * Antes de borrar se comprueba que el pool resuelva a ese esquema, con la primera
 * entrada de su `search_path`. Se hace antes y no después: el borrado es
 * irreversible, así que una comprobación posterior llegaría tarde. El DDL y los
 * adaptadores usan nombres sin calificar, así que escribir en otro esquema sería
 * silencioso. El `lock_timeout` hace que un esquema en uso falle en vez de colgar
 * el pool.
 *
 * @returns el nombre del esquema creado.
 */
const createSchema = async (
  pool: Pool,
  schemaName: string,
  options: CreateSchemaOptions = {},
): Promise<string> => {
  const schema = assertSchemaName(schemaName);

  if (
    !schema.startsWith(TEST_PREFIX) &&
    options.confirmDestructiveReset !== true
  ) {
    // También es un argumento: falta la opción que autoriza el borrado (S18).
    throw new RangeError(
      `el esquema "${schema}" no parece de prueba: el reinicio borra todo. Usá el prefijo "${TEST_PREFIX}" o pasá { confirmDestructiveReset: true } si sabés que no hay datos que preservar.`,
    );
  }

  const client = await pool.connect();
  let opened = false;
  let clean = false;

  try {
    await client.query("begin");
    opened = true;

    // Local a la transacción: no queda pegado a la conexión que vuelve al pool.
    await client.query("set local lock_timeout = '5s'");
    await client.query("set local statement_timeout = '30s'");

    await assertPoolResolvesTo(client, schema);

    // El nombre ya pasó la validación, así que interpolarlo no abre una inyección:
    // un identificador no se puede pasar como parámetro.
    await client.query(`drop schema if exists ${schema} cascade`);
    await client.query(`create schema ${schema}`);
    // Local a la transacción: el DDL sin calificar cae en el esquema nuevo.
    await client.query(`set local search_path to ${schema}`);

    for (const statement of schemaStatements) {
      await client.query(statement);
    }

    await client.query("commit");
    clean = true;

    return schema;
  } catch (error) {
    // Si el rollback cierra limpio, la conexión sirve: se devuelve al pool. Sólo
    // un cierre que falla la deja sucia y hay que destruirla.
    const rolledBack = await client
      .query("rollback")
      .then(() => true)
      .catch(() => false);
    clean = rolledBack;
    throw error;
  } finally {
    client.release(!clean);
  }
};

/**
 * Comprueba, antes del borrado, que las conexiones del pool resuelven ese esquema.
 *
 * No se usa `current_schema()`: devuelve `null` cuando el esquema todavía no
 * existe, que es justo el caso del primer arranque. La primera entrada de
 * `search_path` es la que decide dónde caen los nombres sin calificar.
 */
const assertPoolResolvesTo = async (
  client: PoolClient,
  schemaName: string,
): Promise<void> => {
  const { rows } = await client.query<{ search_path: string }>(
    "select current_setting('search_path') as search_path",
  );
  const resolved = firstSearchPathEntry(rows[0]?.search_path ?? "");

  if (resolved === schemaName) {
    return;
  }

  throw new PostgresSchemaMismatchError(
    `el pool resuelve el esquema "${resolved}", no "${schemaName}": createSchema no borró nada. ` +
      `Apuntá las conexiones al esquema con search_path, por ejemplo: ` +
      `new Pool({ connectionString, options: "-c search_path=${schemaName}" }).`,
  );
};

/**
 * La primera entrada de un `search_path`, sin las comillas que agrega PostgreSQL
 * cuando el identificador las necesita.
 */
const firstSearchPathEntry = (searchPath: string): string => {
  const first = searchPath.split(",")[0]?.trim() ?? "";

  if (!first.startsWith('"') || !first.endsWith('"')) {
    return first;
  }

  return first.slice(1, -1).replaceAll('""', '"');
};

export default createSchema;
