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
import PostgresSession, {
  type SqlSession,
  type TransactionOptions,
} from "./session.js";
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
  /**
   * Esquemas que la sesión resuelve **después** de los cuatro del catálogo.
   *
   * Sirve para compartir la conexión con otro motor o con el sistema que hospeda al
   * catálogo: los esquemas del catálogo van primero, así que sus nombres sin calificar
   * nunca resuelven a una tabla homónima ajena.
   */
  readonly searchPath?: readonly string[];
}

/** Lo que cambia al abrir un catálogo sobre un pool o sobre una sesión ajena. */
export interface CatalogBorrowedOptions {
  /** El nombre base de los esquemas. Por omisión, `catalog`. */
  readonly catalogName?: string;
  /** Esquemas extra después de los cuatro del catálogo, como en `open`. */
  readonly searchPath?: readonly string[];
}

/**
 * El `search_path` de la sesión: los cuatro esquemas del catálogo y, después, los extras.
 *
 * El orden es la garantía: una tabla homónima del sistema que hospeda al catálogo no le
 * gana a la del catálogo, porque su esquema va después (S4).
 */
const searchPathOf = (
  catalogName: string,
  extra: readonly string[] | undefined,
): readonly string[] => [...schemaNamesOf(catalogName), ...(extra ?? [])];

/**
 * La puerta de entrada al catálogo en PostgreSQL: una clase que se encarga de la
 * conexión y de los llamados, para tener todo agrupado (S1).
 *
 * Hay tres formas de armarlo y se distinguen por quién es dueño de la conexión:
 * `Catalog.open` abre su pool y lo cierra en `close()`; `Catalog.withPool` usa el pool
 * del llamador y no lo toca; `Catalog.withSession` se monta sobre una sesión ajena —la de
 * otro motor, por ejemplo— y entonces las escrituras del catálogo caen en la transacción
 * de esa sesión (S5, S6).
 *
 * La sesión es una por catálogo y se comparte con los cuatro adaptadores, así que dos
 * escrituras de esta instancia caen en el mismo cliente (S1). Y como la sesión fija su
 * `search_path` en cada transacción, el catálogo resuelve sus tablas aunque el pool sea
 * de un sistema con nombres homónimos (S4).
 */
export default class Catalog {
  /** El canal de la sesión: los adaptadores y `transaction` trabajan por acá. */
  private readonly channel: SqlSession;
  private readonly name: string;
  /** El pool que el catálogo puede tocar: el propio o uno prestado. `null` si la sesión es ajena. */
  private readonly connection: Pool | null;
  /** El pool que `close()` cierra: sólo el que abrió `open`. */
  private owned: Pool | null;

  private constructor(
    session: SqlSession,
    name: string,
    connection: Pool | null,
    owned: Pool | null,
  ) {
    this.channel = session;
    this.name = name;
    this.connection = connection;
    this.owned = owned;
  }

  /**
   * Abre el catálogo con un pool propio, del tamaño que pida el llamador.
   *
   * Abrir no conecta: `pg` abre la primera conexión con la primera consulta. El pool
   * queda con el `search_path` del catálogo porque `createSchema` lo comprueba antes de
   * borrar; la sesión lo vuelve a fijar en cada transacción, con los extras del llamador.
   */
  static open(options: CatalogOpenOptions): Catalog {
    const name = assertCatalogName(options.catalogName ?? DEFAULT_CATALOG_NAME);
    const searchPath = searchPathOf(name, options.searchPath);

    const pool = new Pool({
      connectionString: options.connectionString,
      options: `-c search_path=${searchPath.join(",")}`,
      ...(options.poolSize === undefined ? {} : { max: options.poolSize }),
    });

    return new Catalog(
      new PostgresSession(pool, { searchPath }),
      name,
      pool,
      pool,
    );
  }

  /**
   * El catálogo sobre un pool que ya existe, que `close()` no cierra.
   *
   * La sesión fija el `search_path` de cada transacción, así que el pool no necesita
   * estar configurado para este catálogo: `createSchema` sí lo comprueba, porque el
   * reinicio corre sobre el pool y no sobre la sesión.
   */
  static withPool(
    pool: Pool,
    options: string | CatalogBorrowedOptions = {},
  ): Catalog {
    const borrowed =
      typeof options === "string" ? { catalogName: options } : options;
    const name = assertCatalogName(
      borrowed.catalogName ?? DEFAULT_CATALOG_NAME,
    );

    return new Catalog(
      new PostgresSession(pool, {
        searchPath: searchPathOf(name, borrowed.searchPath),
      }),
      name,
      pool,
      null,
    );
  }

  /**
   * El catálogo sobre una sesión ajena: la de otro motor, en la misma base (S5).
   *
   * El catálogo no toca el `search_path` de esa sesión —lo decide su dueño—, así que el
   * esquema tiene que resolver los cuatro esquemas del catálogo, o los nombres sin
   * calificar del adaptador van a fallar o, peor, a leer otra tabla. Tampoco puede
   * reiniciar el esquema ni prestar el pool: eso lo administra quien abrió la sesión.
   */
  static withSession(
    session: SqlSession,
    options: Omit<CatalogBorrowedOptions, "searchPath"> = {},
  ): Catalog {
    const name = assertCatalogName(options.catalogName ?? DEFAULT_CATALOG_NAME);

    return new Catalog(session, name, null, null);
  }

  /** El nombre base del catálogo. */
  get catalogName(): string {
    return this.name;
  }

  /** Los cuatro esquemas del catálogo, en orden de creación. */
  get schemas(): readonly string[] {
    return schemaNamesOf(this.name);
  }

  /** La sesión, para que un host pueda abrir la transacción que el catálogo comparte. */
  get session(): SqlSession {
    return this.channel;
  }

  /** La conexión, para el SQL que el llamador necesite fuera de los puertos. */
  get pool(): Pool {
    if (this.connection === null) {
      throw new Error(
        "este catálogo corre sobre una sesión ajena: el pool lo tiene quien la abrió",
      );
    }

    return this.connection;
  }

  /**
   * Corre el trabajo en una transacción: la unidad de trabajo del adaptador (S3).
   *
   * Si ya hay una abierta en esta pila, se une —es el caso del motor que coordina varios
   * agregados—; si no, la abre y decide el `commit` o el `rollback`. El motor no ofrece
   * esto como puerto porque no coordina agregados entre sí; esto es del almacén.
   */
  transaction<T>(
    work: () => Promise<T>,
    options: TransactionOptions = {},
  ): Promise<T> {
    return this.channel.transaction(work, options);
  }

  /**
   * Borra los cuatro esquemas si existen y los crea de nuevo, enteros (S7).
   *
   * No es una migración: es el reinicio de una base de prueba. Sobre una base con
   * datos reales, esto borra todo, así que sólo se permite en catálogos
   * `catalog_test_*` o con `confirmDestructiveReset` explícito. Sobre una sesión ajena no
   * corre: el esquema lo administra quien la abrió.
   */
  async createSchema(
    options: CreateSchemaOptions = {},
  ): Promise<readonly string[]> {
    if (this.connection === null) {
      throw new Error(
        "este catálogo corre sobre una sesión ajena: el esquema lo crea quien la abrió",
      );
    }

    return createSchema(this.connection, this.name, options);
  }

  articles(): ArticleRepository {
    return new PostgresArticleRepository(this.channel);
  }

  categories(): CategoryRepository {
    return new PostgresCategoryRepository(this.channel);
  }

  attributes(): AttributeRepository {
    return new PostgresAttributeRepository(this.channel);
  }

  compatibilities(): CompatibilityRepository {
    return new PostgresCompatibilityRepository(this.channel);
  }

  /**
   * Cierra el pool, y sólo si lo abrió este catálogo.
   *
   * Un pool prestado o una sesión ajena quedan como estaban: cerrarlos no es de quien los
   * pidió prestados (S6). Cerrar dos veces no hace nada.
   */
  async close(): Promise<void> {
    const owned = this.owned;
    this.owned = null;
    await owned?.end();
  }
}
