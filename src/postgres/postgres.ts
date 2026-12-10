import type { Pool } from "pg";

import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";
import createSchema, { type CreateSchemaOptions } from "./createSchema.js";
import PostgresArticleRepository from "./postgresArticleRepository.js";
import PostgresAttributeRepository from "./postgresAttributeRepository.js";
import PostgresCategoryRepository from "./postgresCategoryRepository.js";
import PostgresCompatibilityRepository from "./postgresCompatibilityRepository.js";

/**
 * Acceso a los adaptadores de PostgreSQL: una clase con métodos estáticos que
 * devuelven la implementación del puerto (S5).
 *
 * Los adaptadores trabajan con nombres de tabla sin calificar, así que el esquema
 * lo elige el `search_path` del pool. `createSchema` crea el esquema y comprueba
 * que el pool apunte ahí antes de borrar: si no coincide, falla en vez de escribir
 * en otro lado (S16).
 */
export default class Postgres {
  static articles(pool: Pool): ArticleRepository {
    return new PostgresArticleRepository(pool);
  }

  static categories(pool: Pool): CategoryRepository {
    return new PostgresCategoryRepository(pool);
  }

  static attributes(pool: Pool): AttributeRepository {
    return new PostgresAttributeRepository(pool);
  }

  static compatibilities(pool: Pool): CompatibilityRepository {
    return new PostgresCompatibilityRepository(pool);
  }

  /**
   * Borra el esquema si existe y lo crea de nuevo, entero (S3).
   *
   * No es una migración: es el reinicio de una base de prueba. Sobre una base con
   * datos reales, esto borra todo, así que sólo se permite en esquemas
   * `catalog_test_*` o con `confirmDestructiveReset` explícito (S16).
   */
  static createSchema(
    pool: Pool,
    schemaName: string,
    options: CreateSchemaOptions = {},
  ): Promise<string> {
    return createSchema(pool, schemaName, options);
  }
}
