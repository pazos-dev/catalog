import type { Pool } from "pg";

import type ArticleRepository from "../../src/core/domain/article/articleRepository.js";
import type AttributeRepository from "../../src/core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../../src/core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../../src/core/domain/compatibility/compatibilityRepository.js";
import { assertCatalogName, Catalog } from "../../src/postgres/index.js";

/**
 * Base de las pruebas de integración: un Postgres real, un catálogo por archivo.
 *
 * La conexión sale de `CATALOG_PG_URL` y, si no está, va a la instancia local de
 * desarrollo. Cada archivo de prueba usa su propio catálogo porque los procesos de
 * vitest corren en paralelo: dos archivos borrando y creando los mismos esquemas se
 * pisarían.
 *
 * El catálogo se abre con la puerta de entrada (`Catalog.open`), que arma el
 * `search_path` del pool con los cuatro esquemas de dominio, así que `createSchema`
 * encuentra su familia. Los adaptadores no dependen de ese `search_path`: cada sentencia
 * nombra el esquema de su dominio.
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
  const catalog = Catalog.open({
    connectionString: connectionString(),
    catalogName,
    poolSize: 4,
  });

  await catalog.createSchema();

  return {
    pool: catalog.pool,
    catalogName,
    schemas: catalog.schemas,
    searchPath: catalog.schemas.join(","),
    articles: catalog.articles(),
    attributes: catalog.attributes(),
    categories: catalog.categories(),
    compatibilities: catalog.compatibilities(),
    reset: async () => {
      await catalog.createSchema();
    },
    close: async () => {
      await catalog.close();
    },
  };
};
