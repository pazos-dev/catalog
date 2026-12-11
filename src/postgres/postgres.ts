import type { Pool } from "pg";

import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";
import { DEFAULT_CATALOG_NAME } from "./catalog.js";
import createSchema, {
  assertCatalogName,
  type CreateSchemaOptions,
} from "./createSchema.js";
import PostgresArticleRepository from "./articles/repository.js";
import PostgresAttributeRepository from "./attributes/repository.js";
import PostgresCategoryRepository from "./categories/repository.js";
import PostgresCompatibilityRepository from "./compatibilities/repository.js";
import { catalogSchemasOf } from "./schemas/index.js";
import PostgresSession from "./session.js";

/**
 * Acceso a los adaptadores de PostgreSQL: una clase con métodos estáticos que
 * devuelven la implementación del puerto (S5).
 *
 * Cada adaptador recibe el nombre del catálogo y lo convierte en sus cuatro esquemas
 * —`<base>_articles`, `<base>_categories`, …—, que son los que nombran sus sentencias:
 * el catálogo lo elige el adaptador y no el `search_path` del pool. `Catalog` es
 * la puerta de entrada que arma ese pool y este acceso; `createSchema` crea los
 * esquemas y comprueba que el pool los resuelva antes de borrar: si no coincide, falla
 * en vez de escribir en otro lado (S16).
 *
 * Cada método arma la sesión de su adaptador sobre el pool que recibe. Compartir una
 * sesión entre adaptadores —para que dos escrituras caigan en la misma transacción— es
 * lo que hace quien los pide todos juntos: `Catalog`.
 */
export default class Postgres {
  /**
   * El repositorio de artículos sobre el pool.
   *
   * `catalogName` es el nombre base de los esquemas; sin él, `catalog`. Se valida acá,
   * una sola vez, porque sus esquemas se interpolan en las sentencias.
   */
  static articles(pool: Pool, catalogName: string): ArticleRepository {
    return new PostgresArticleRepository(
      new PostgresSession(pool),
      catalogSchemasOf(assertCatalogName(catalogName)),
    );
  }

  /** El repositorio de categorías sobre el pool; ver `articles` para el catálogo. */
  static categories(pool: Pool, catalogName: string): CategoryRepository {
    return new PostgresCategoryRepository(
      new PostgresSession(pool),
      catalogSchemasOf(assertCatalogName(catalogName)),
    );
  }

  /** El repositorio de atributos sobre el pool; ver `articles` para el catálogo. */
  static attributes(pool: Pool, catalogName: string): AttributeRepository {
    return new PostgresAttributeRepository(
      new PostgresSession(pool),
      catalogSchemasOf(assertCatalogName(catalogName)),
    );
  }

  /** El repositorio de compatibilidades sobre el pool; ver `articles` para el catálogo. */
  static compatibilities(
    pool: Pool,
    catalogName: string,
  ): CompatibilityRepository {
    return new PostgresCompatibilityRepository(
      new PostgresSession(pool),
      catalogSchemasOf(assertCatalogName(catalogName)),
    );
  }

  /**
   * Borra los esquemas del catálogo si existen y los crea de nuevo, enteros (S7).
   *
   * No es una migración: es el reinicio de una base de prueba. Sobre una base con
   * datos reales, esto borra todo, así que sólo se permite en catálogos
   * `catalog_test_*` o con `confirmDestructiveReset` explícito (S16).
   */
  static createSchema(
    pool: Pool,
    catalogName: string,
    options: CreateSchemaOptions = {},
  ): Promise<readonly string[]> {
    return createSchema(pool, catalogName, options);
  }
}
