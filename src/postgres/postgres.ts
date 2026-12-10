import type { Pool } from "pg";

import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";
import createSchema, { type CreateSchemaOptions } from "./createSchema.js";
import PostgresArticleRepository from "./articles/repository.js";
import PostgresAttributeRepository from "./attributes/repository.js";
import PostgresCategoryRepository from "./categories/repository.js";
import PostgresCompatibilityRepository from "./compatibilities/repository.js";
import PostgresSession from "./session.js";

/**
 * Acceso a los adaptadores de PostgreSQL: una clase con métodos estáticos que
 * devuelven la implementación del puerto (S5).
 *
 * Los adaptadores trabajan con nombres de tabla sin calificar, así que el catálogo lo
 * elige el `search_path` del pool. `Catalog` es la puerta de entrada que arma ese pool
 * y este acceso; `createSchema` crea los esquemas y comprueba que el pool los resuelva
 * antes de borrar: si no coincide, falla en vez de escribir en otro lado (S16).
 *
 * Cada método arma la sesión de su adaptador sobre el pool que recibe. Compartir una
 * sesión entre adaptadores —para que dos escrituras caigan en la misma transacción— es
 * lo que hace quien los pide todos juntos: `Catalog`.
 */
export default class Postgres {
  static articles(pool: Pool): ArticleRepository {
    return new PostgresArticleRepository(new PostgresSession(pool));
  }

  static categories(pool: Pool): CategoryRepository {
    return new PostgresCategoryRepository(new PostgresSession(pool));
  }

  static attributes(pool: Pool): AttributeRepository {
    return new PostgresAttributeRepository(new PostgresSession(pool));
  }

  static compatibilities(pool: Pool): CompatibilityRepository {
    return new PostgresCompatibilityRepository(new PostgresSession(pool));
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
