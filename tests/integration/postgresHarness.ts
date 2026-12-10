import { Pool } from "pg";

import type ArticleRepository from "../../src/core/domain/article/articleRepository.js";
import type AttributeRepository from "../../src/core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../../src/core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../../src/core/domain/compatibility/compatibilityRepository.js";
import { assertSchemaName, Postgres } from "../../src/postgres/index.js";

/**
 * Base de las pruebas de integración: un Postgres real, un esquema por archivo.
 *
 * La conexión sale de `CATALOG_PG_URL` y, si no está, va a la instancia local de
 * desarrollo. Cada archivo de prueba usa su propio esquema porque los procesos de
 * vitest corren en paralelo: dos archivos borrando y creando el mismo esquema se
 * pisarían.
 *
 * El esquema lo elige el `search_path` del pool, así que el adaptador no necesita
 * saber su nombre y el DDL es el mismo para cualquiera.
 */
export interface PostgresHarness {
  readonly pool: Pool;
  readonly schema: string;
  readonly articles: ArticleRepository;
  readonly attributes: AttributeRepository;
  readonly categories: CategoryRepository;
  readonly compatibilities: CompatibilityRepository;
  /** Borra el esquema y lo vuelve a crear: cada prueba arranca vacía (S3, S4). */
  reset(): Promise<void>;
  close(): Promise<void>;
}

const connectionString = (): string =>
  process.env["CATALOG_PG_URL"] ??
  "postgresql://postgres:postgres@127.0.0.1:5432/postgres";

/** La conexión de prueba, para las suites que arman su propio pool. */
export const pgConnectionString = (): string => connectionString();

/** Sufijo aleatorio: dos corridas del mismo archivo no comparten esquema. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

export const openHarness = async (label: string): Promise<PostgresHarness> => {
  const schema = assertSchemaName(`catalog_test_${label}_${suffix()}`);
  const pool = new Pool({
    connectionString: connectionString(),
    options: `-c search_path=${schema}`,
    max: 4,
  });

  await Postgres.createSchema(pool, schema);

  return {
    pool,
    schema,
    articles: Postgres.articles(pool),
    attributes: Postgres.attributes(pool),
    categories: Postgres.categories(pool),
    compatibilities: Postgres.compatibilities(pool),
    reset: async () => {
      await Postgres.createSchema(pool, schema);
    },
    close: async () => {
      await pool.end();
    },
  };
};
