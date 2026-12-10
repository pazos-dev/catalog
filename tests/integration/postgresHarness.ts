import { Pool } from "pg";

import type ArticleRepository from "../../src/core/domain/article/articleRepository.js";
import type AttributeRepository from "../../src/core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../../src/core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../../src/core/domain/compatibility/compatibilityRepository.js";
import {
  assertCatalogName,
  Postgres,
  schemaNamesOf,
} from "../../src/postgres/index.js";

/**
 * Base de las pruebas de integración: un Postgres real, un catálogo por archivo.
 *
 * La conexión sale de `CATALOG_PG_URL` y, si no está, va a la instancia local de
 * desarrollo. Cada archivo de prueba usa su propio catálogo porque los procesos de
 * vitest corren en paralelo: dos archivos borrando y creando los mismos esquemas se
 * pisarían.
 *
 * El pool se arma acá con el `search_path` de los cuatro esquemas de dominio, que es lo
 * único que necesitan los adaptadores para trabajar con nombres sin calificar.
 */
export interface PostgresHarness {
  readonly pool: Pool;
  readonly catalogName: string;
  /** Los cuatro esquemas del catálogo, en orden de creación (S2). */
  readonly schemas: readonly string[];
  /** El `search_path` del pool, para armar otro pool que resuelva el mismo catálogo. */
  readonly searchPath: string;
  readonly articles: ArticleRepository;
  readonly attributes: AttributeRepository;
  readonly categories: CategoryRepository;
  readonly compatibilities: CompatibilityRepository;
  /** Borra los esquemas y los vuelve a crear: cada prueba arranca vacía (S3, S4). */
  reset(): Promise<void>;
  close(): Promise<void>;
}

const connectionString = (): string =>
  process.env["CATALOG_PG_URL"] ??
  "postgresql://postgres:postgres@127.0.0.1:5432/postgres";

/** La conexión de prueba, para las suites que arman su propio pool. */
export const pgConnectionString = (): string => connectionString();

/** Sufijo aleatorio: dos corridas del mismo archivo no comparten catálogo. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

export const openHarness = async (label: string): Promise<PostgresHarness> => {
  const catalogName = assertCatalogName(`catalog_test_${label}_${suffix()}`);
  const schemas = schemaNamesOf(catalogName);
  const pool = new Pool({
    connectionString: connectionString(),
    options: `-c search_path=${schemas.join(",")}`,
    max: 4,
  });

  await Postgres.createSchema(pool, catalogName);

  return {
    pool,
    catalogName,
    schemas,
    searchPath: schemas.join(","),
    articles: Postgres.articles(pool),
    attributes: Postgres.attributes(pool),
    categories: Postgres.categories(pool),
    compatibilities: Postgres.compatibilities(pool),
    reset: async () => {
      await Postgres.createSchema(pool, catalogName);
    },
    close: async () => {
      await pool.end();
    },
  };
};
