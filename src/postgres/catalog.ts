import { Pool } from "pg";

import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";
import createSchema, {
  assertCatalogName,
  type CreateSchemaOptions,
} from "./createSchema.js";
import PostgresArticleRepository from "./articles/repository.js";
import PostgresAttributeRepository from "./attributes/repository.js";
import PostgresCategoryRepository from "./categories/repository.js";
import PostgresCompatibilityRepository from "./compatibilities/repository.js";
import PostgresSession from "./session.js";
import { schemaNamesOf } from "./schemas/index.js";

/** El nombre base con el que se arma el catálogo si el llamador no elige otro. */
export const DEFAULT_CATALOG_NAME = "catalog";

export interface CatalogOpenOptions {
  /** La conexión a PostgreSQL, tal como la entiende `pg`. */
  readonly connectionString: string;
  /**
   * El nombre base de los esquemas: `<base>_attributes`, `<base>_categories`, … Por
   * omisión, `catalog`.
   */
  readonly catalogName?: string;
  /** Conexiones simultáneas del pool; sin el número, la omisión de `pg` (10). */
  readonly poolSize?: number;
}

/**
 * La puerta de entrada al catálogo en PostgreSQL: una clase que se encarga de la
 * conexión y de los llamados, para tener todo agrupado (S1).
 *
 * `Catalog.open` arma el pool con el `search_path` de los cuatro esquemas de dominio,
 * que es lo único que necesitan los adaptadores para trabajar con nombres sin
 * calificar (S6). `Catalog.withPool` hace lo mismo sobre un pool que arma el llamador,
 * que entonces se encarga de ese `search_path`.
 *
 * La sesión es una por catálogo y se comparte con los cuatro adaptadores: dos escrituras
 * que salgan de esta instancia caen en el mismo cliente —y en la misma transacción, si
 * el llamador abrió una— en vez de abrir cada una la suya (S1).
 */
export default class Catalog {
  private readonly session: PostgresSession;

  private constructor(
    private readonly connection: Pool,
    private readonly name: string,
  ) {
    this.session = new PostgresSession(connection);
  }

  /**
   * Abre el catálogo: un pool propio, con el `search_path` de sus cuatro esquemas.
   *
   * Abrir no conecta: `pg` abre la primera conexión con la primera consulta.
   */
  static open(options: CatalogOpenOptions): Catalog {
    const name = assertCatalogName(options.catalogName ?? DEFAULT_CATALOG_NAME);

    const pool = new Pool({
      connectionString: options.connectionString,
      // Los adaptadores usan nombres sin calificar: el catálogo entero se resuelve por
      // el search_path, y el orden respeta las dependencias entre esquemas (S5, S6).
      options: `-c search_path=${schemaNamesOf(name).join(",")}`,
      ...(options.poolSize === undefined ? {} : { max: options.poolSize }),
    });

    return new Catalog(pool, name);
  }

  /**
   * El catálogo de un pool que ya existe.
   *
   * El `search_path` del pool tiene que resolver los cuatro esquemas: `createSchema`
   * lo comprueba antes de borrar y falla si no coincide, en vez de escribir en otro
   * lado.
   */
  static withPool(
    pool: Pool,
    catalogName: string = DEFAULT_CATALOG_NAME,
  ): Catalog {
    return new Catalog(pool, assertCatalogName(catalogName));
  }

  /** El nombre base del catálogo. */
  get catalogName(): string {
    return this.name;
  }

  /** Los cuatro esquemas del catálogo, en orden de creación. */
  get schemas(): readonly string[] {
    return schemaNamesOf(this.name);
  }

  /** La conexión, para el SQL que el llamador necesite fuera de los puertos. */
  get pool(): Pool {
    return this.connection;
  }

  /**
   * Borra los cuatro esquemas si existen y los crea de nuevo, enteros (S7).
   *
   * No es una migración: es el reinicio de una base de prueba. Sobre una base con
   * datos reales, esto borra todo, así que sólo se permite en catálogos
   * `catalog_test_*` o con `confirmDestructiveReset` explícito.
   */
  createSchema(options: CreateSchemaOptions = {}): Promise<readonly string[]> {
    return createSchema(this.connection, this.name, options);
  }

  articles(): ArticleRepository {
    return new PostgresArticleRepository(this.session);
  }

  categories(): CategoryRepository {
    return new PostgresCategoryRepository(this.session);
  }

  attributes(): AttributeRepository {
    return new PostgresAttributeRepository(this.session);
  }

  compatibilities(): CompatibilityRepository {
    return new PostgresCompatibilityRepository(this.session);
  }

  /** Cierra el pool, que no se puede volver a usar después. */
  close(): Promise<void> {
    return this.connection.end();
  }
}
