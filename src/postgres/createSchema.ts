import type { Pool, PoolClient } from "pg";

import { PostgresSchemaMismatchError } from "./shared/errors.js";
import {
  MAX_CATALOG_NAME_LENGTH,
  catalogDomains,
  schemaNameOf,
  schemaNamesOf,
  scriptsOf,
} from "./schemas/index.js";

/** Un nombre de esquema que se puede interpolar sin comillas ni comodines. */
const VALID_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

/** Esquemas que nunca se tocan: son del sistema o los usa la aplicación. */
const RESERVED_NAMES = new Set(["public", "pg_catalog", "information_schema"]);

/** El prefijo que distingue un catálogo de prueba de uno de aplicación. */
const TEST_PREFIX = "catalog_test_";

/** El prefijo de los esquemas internos de PostgreSQL (`pg_temp`, `pg_toast`, …). */
const SYSTEM_PREFIX = "pg_";

/** La extensión que necesita el índice de búsqueda por trigramas (S9). */
const TRIGRAM_EXTENSION = "pg_trgm";

/** El esquema donde se instala si no está: `public` es el que nadie borra. */
const EXTENSION_SCHEMA = "public";

export interface CreateSchemaOptions {
  /**
   * Permite borrar un catálogo que no lleva el prefijo de prueba. Es la válvula de
   * escape para un nombre elegido a mano; sin ella, sólo se reinician catálogos
   * `catalog_test_*`.
   */
  readonly confirmDestructiveReset?: boolean;
}

/**
 * Valida un nombre de esquema que se va a interpolar en el DDL (S16).
 *
 * Acepta sólo identificadores simples en minúsculas y rechaza los esquemas que nunca
 * son de prueba: `public`, los del sistema y cualquier `pg_*`. Se exporta para que el
 * arranque de las pruebas valide lo mismo antes de armar el `search_path` del pool.
 *
 * Rechaza con `RangeError` y no con un error de infraestructura: el nombre es un
 * argumento del llamador y se juzga antes de tocar la base, así que ninguna parte del
 * almacén falló (S18).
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
      `el esquema "${name}" es del sistema o es "public": createSchema no lo toca. Elegí un catálogo de prueba, por ejemplo "catalog_test".`,
    );
  }

  return name;
};

/**
 * Valida el nombre base de un catálogo, que es lo que recibe `createSchema` (S7).
 *
 * Es el mismo identificador de `assertSchemaName` más un límite propio: a cada esquema
 * se le agrega `_<dominio>`, así que la base tiene que dejar lugar para el sufijo más
 * largo dentro de los 63 bytes de un identificador de PostgreSQL. Sin ese límite, el
 * nombre del esquema `compatibilities` se cortaría en silencio.
 *
 * @returns el nombre base, ya validado.
 */
export const assertCatalogName = (name: string): string => {
  const catalog = assertSchemaName(name);

  if (catalog.length > MAX_CATALOG_NAME_LENGTH) {
    throw new RangeError(
      `nombre de catálogo inválido: "${catalog}" mide ${catalog.length} caracteres y el máximo es ${MAX_CATALOG_NAME_LENGTH}. ` +
        `Cada esquema le agrega "_<dominio>" y "compatibilities" es el sufijo más largo, así que un nombre más largo se cortaría al crear el esquema.`,
    );
  }

  return catalog;
};

/**
 * Crea el catálogo desde cero: borra sus esquemas si existen y los vuelve a armar
 * enteros (S3, S4, S7).
 *
 * Un catálogo es un esquema por dominio —`attributes`, `categories`, `articles` y
 * `compatibilities`— nombrados `<base>_<dominio>` (S2). El DDL de cada dominio se
 * aplica con el `search_path` puesto en su esquema, así que las sentencias van sin
 * calificar y las referencias entre dominios resuelven al esquema hermano ya creado
 * (S5, S6).
 *
 * No hay migraciones: el esquema no se actualiza, se rehace. Eso sólo es aceptable
 * porque esta base es de prueba y no guarda datos reales, así que el borrado
 * destructivo se limita a los nombres `catalog_test_*`; para cualquier otro hace falta
 * `confirmDestructiveReset` (S16). `public` y los esquemas del sistema se rechazan
 * siempre.
 *
 * Antes de borrar se comprueba que el pool resuelva los cuatro esquemas, en orden, con
 * las primeras entradas de su `search_path`. Se hace antes y no después: el borrado es
 * irreversible, así que una comprobación posterior llegaría tarde. El DDL del reinicio
 * va sin calificar y cae donde apunta el `search_path`, así que escribir en otro
 * catálogo sería silencioso; las consultas de los adaptadores ya no dependen de esto
 * porque califican su esquema (S14). El `lock_timeout` hace que un esquema en uso falle
 * en vez de colgar el pool.
 *
 * @returns los nombres de los esquemas creados, en orden de creación.
 */
const createSchema = async (
  pool: Pool,
  catalogName: string,
  options: CreateSchemaOptions = {},
): Promise<readonly string[]> => {
  const base = assertCatalogName(catalogName);

  if (
    !base.startsWith(TEST_PREFIX) &&
    options.confirmDestructiveReset !== true
  ) {
    // También es un argumento: falta la opción que autoriza el borrado (S18).
    throw new RangeError(
      `el catálogo "${base}" no parece de prueba: el reinicio borra todo. Usá el prefijo "${TEST_PREFIX}" o pasá { confirmDestructiveReset: true } si sabés que no hay datos que preservar.`,
    );
  }

  const schemas = schemaNamesOf(base);
  const client = await pool.connect();
  let opened = false;
  let clean = false;

  try {
    // Antes de la transacción: si otra conexión la está instalando en este momento,
    // el `create` de acá rechaza y la comprobación de después lee el resultado en vez
    // de caer en una transacción abortada (S9).
    await ensureTrigramExtension(client);
    await client.query("begin");
    opened = true;

    // Local a la transacción: no queda pegado a la conexión que vuelve al pool.
    await client.query("set local lock_timeout = '5s'");
    await client.query("set local statement_timeout = '30s'");

    await assertPoolResolvesTo(client, schemas);

    // Los nombres ya pasaron la validación, así que interpolarlos no abre una
    // inyección: un identificador no se puede pasar como parámetro. Con cascada
    // porque un esquema del catálogo se lleva sus tablas y no vive solo.
    await client.query(`drop schema if exists ${schemas.join(", ")} cascade`);

    for (const domain of catalogDomains) {
      const schema = schemaNameOf(base, domain);

      await client.query(`create schema ${schema}`);
      // Local a la transacción: el DDL sin calificar de este dominio cae en su esquema
      // y sus referencias resuelven a los esquemas ya creados (S5, S6).
      await client.query(
        `set local search_path to ${searchPathFor(schemas, schema)}`,
      );

      for (const script of scriptsOf(domain)) {
        await client.query(script);
      }
    }

    await client.query("commit");
    clean = true;

    return schemas;
  } catch (error) {
    // Si el rollback cierra limpio, la conexión sirve: se devuelve al pool. Sólo un
    // cierre que falla la deja sucia y hay que destruirla.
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

/** El `search_path` de un dominio: su esquema primero y después los demás. */
const searchPathFor = (schemas: readonly string[], current: string): string =>
  [current, ...schemas.filter((name) => name !== current)].join(", ");

/** Indica si la extensión ya está instalada, en el esquema que sea. */
const extensionInstalled = async (client: PoolClient): Promise<boolean> => {
  const { rows } = await client.query(
    "select 1 from pg_extension where extname = $1",
    [TRIGRAM_EXTENSION],
  );

  return rows.length > 0;
};

/**
 * Instala `pg_trgm` si falta: es la única dependencia de PostgreSQL del catálogo (S9).
 *
 * El índice de búsqueda por trigramas es la razón, y no hace falta nada más de la
 * extensión. Se instala en `public` y no en un esquema del catálogo: el reinicio borra
 * los esquemas del catálogo con cascada y se llevaría la extensión, que comparten
 * otros catálogos y otras suites que corren en paralelo. Si ya está instalada —en
 * `public` o en cualquier otro esquema— `if not exists` la deja donde está: el índice
 * resuelve su opclass desde `pg_extension.extnamespace`, así que no depende del
 * `search_path` de la conexión.
 *
 * Corre fuera de la transacción del reinicio a propósito. Dos reinicios simultáneos
 * pueden instalar la extensión a la vez y el que pierde recibe el rechazo del catálogo
 * (`duplicate_object` o una clave única de `pg_extension`); ahí se vuelve a comprobar
 * y, si el otro ya la dejó, sigue. Adentro de la transacción esa comprobación sería
 * imposible: la transacción quedaría abortada.
 */
const ensureTrigramExtension = async (client: PoolClient): Promise<void> => {
  if (await extensionInstalled(client)) {
    return;
  }

  try {
    await client.query(
      `create extension if not exists ${TRIGRAM_EXTENSION} schema ${EXTENSION_SCHEMA}`,
    );
  } catch (error) {
    // Otro reinicio ganó la carrera: si la extensión ya está, sirve igual.
    if (!(await extensionInstalled(client))) {
      throw error;
    }
  }
};

/**
 * Comprueba, antes del borrado, que las conexiones del pool resuelven este catálogo.
 *
 * No se usa `current_schema()`: devuelve `null` cuando el esquema todavía no existe,
 * que es justo el caso del primer arranque. Lo que decide dónde caen los nombres sin
 * calificar son las primeras entradas del `search_path`, y tienen que ser los cuatro
 * esquemas del catálogo, en orden de creación.
 */
const assertPoolResolvesTo = async (
  client: PoolClient,
  expected: readonly string[],
): Promise<void> => {
  const { rows } = await client.query<{ search_path: string }>(
    "select current_setting('search_path') as search_path",
  );
  const resolved = searchPathEntries(rows[0]?.search_path ?? "").slice(
    0,
    expected.length,
  );

  if (
    resolved.length === expected.length &&
    resolved.every((name, index) => name === expected[index])
  ) {
    return;
  }

  throw new PostgresSchemaMismatchError(
    `el pool resuelve "${resolved.join(", ")}", no "${expected.join(", ")}": createSchema no borró nada. ` +
      `Armá las conexiones con Catalog.open({ connectionString }), que pone los cuatro esquemas en el search_path, ` +
      `o pasá options: "-c search_path=${expected.join(",")}" al Pool.`,
  );
};

/**
 * Las entradas de un `search_path`, sin las comillas que agrega PostgreSQL cuando el
 * identificador las necesita.
 */
const searchPathEntries = (searchPath: string): readonly string[] =>
  searchPath.split(",").map(unquoteEntry);

/** Una entrada del `search_path` sin las comillas que la envuelven. */
const unquoteEntry = (entry: string): string => {
  const name = entry.trim();

  if (!name.startsWith('"') || !name.endsWith('"')) {
    return name;
  }

  return name.slice(1, -1).replaceAll('""', '"');
};

export default createSchema;
