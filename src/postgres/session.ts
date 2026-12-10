import { AsyncLocalStorage } from "node:async_hooks";
import { Pool } from "pg";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";

import { PostgresTransactionCloseError } from "./shared/errors.js";

/** El aislamiento que puede pedir una lectura que necesita una sola foto. */
export interface TransactionOptions {
  /** `repeatable read`, para una lectura que necesita una sola foto. */
  readonly isolation?: "snapshot";
  readonly readOnly?: boolean;
}

/**
 * El contrato que consumen los adaptadores: lo mínimo que necesitan para trabajar.
 *
 * Es deliberadamente estructural y no una clase, para que otra sesión —la de otro
 * motor, en la misma base— pueda satisfacerlo sin que el catálogo dependa de su paquete
 * (S5). Una sesión ajena ejecuta las mismas sentencias y decide su propia transacción.
 */
export interface SqlSession {
  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>>;
  transaction<T>(
    work: () => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T>;
}

/** La transacción abierta en esta pila asíncrona. */
type OpenTransaction = { readonly client: PoolClient };

/** Las opciones con las que se arma la sesión, más allá del pool. */
export interface PostgresSessionOptions {
  /**
   * Los esquemas con los que cada transacción fija su `search_path`, en orden.
   *
   * Sin la lista la sesión no toca `search_path`: el pool ya lo configuró. Con ella, cada
   * transacción que la sesión abre apunta sus nombres sin calificar al catálogo, aunque
   * el pool resuelva otro esquema (S4).
   */
  readonly searchPath?: readonly string[];
}

export interface PostgresOpenOptions {
  /** La conexión a PostgreSQL, tal como la entiende `pg`. */
  readonly connectionString: string;
  /** Conexiones simultáneas del pool; sin el número, la omisión de `pg` (10). */
  readonly poolSize?: number;
  /** Los esquemas de la sesión, en orden. Sin la lista, la sesión no toca `search_path`. */
  readonly searchPath?: readonly string[];
}

/** Un `search_path` que se interpola sin comillas: un identificador simple. */
const VALID_ENTRY = /^[a-z_][a-z0-9_]{0,62}$/;

/** La foto: todas las consultas ven el mismo instante y no pueden escribir (S14). */
const SNAPSHOT_BEGIN =
  "begin transaction isolation level repeatable read read only";

/** La opción de transacción de una lectura que necesita un solo instante (S14). */
const SNAPSHOT: TransactionOptions = { isolation: "snapshot", readOnly: true };

/**
 * Corre una lectura entera en una sola foto, por cualquier sesión del contrato (S14).
 *
 * La foto es un pedido de transacción y no un método más del contrato: `SqlSession` es
 * deliberadamente de dos miembros, así que una sesión ajena no tiene que ofrecer
 * `snapshot` (S5).
 */
export const inSnapshot = <T>(
  session: SqlSession,
  work: () => Promise<T>,
): Promise<T> => session.transaction(work, SNAPSHOT);

/**
 * Una lectura de diagnóstico hecha justo después de un rechazo (S13).
 *
 * Cuando la transacción que falló la abrió otro —una sesión ajena que se unió— sigue
 * abierta y abortada, así que cualquier consulta en ella rechaza. El diagnóstico es
 * opcional: sin él, el rechazo se nombra con el dato que ya se tiene y el error original
 * viaja como causa. Con una sesión propia el `rollback` ya ocurrió, y ahí la lectura ve
 * el estado guardado.
 */
export const diagnoseRows = async <Row extends QueryResultRow>(
  read: () => Promise<QueryResult<Row>>,
): Promise<readonly Row[]> =>
  read().then(
    (result) => result.rows,
    () => [],
  );

const beginOf = (options: TransactionOptions): string => {
  if (options.isolation === "snapshot") {
    return SNAPSHOT_BEGIN;
  }

  return options.readOnly === true ? "begin read only" : "begin";
};

/**
 * El paso del cierre que falló, para que el mensaje diga qué quedó incierto.
 *
 * Con el `commit` intentado el estado del servidor no se conoce; sin él, la
 * conexión quedó con la transacción abierta o abortada. Los dos casos destruyen la
 * conexión (S16).
 */
const closeStageOf = (opened: boolean, workDone: boolean): string => {
  if (!opened) {
    return "no abrió: la conexión se destruyó";
  }

  return workDone
    ? "el commit no cerró limpio: no se sabe si la escritura quedó guardada, y la conexión se destruyó"
    : "el rollback no cerró limpio: la conexión quedó sucia y se destruyó";
};

/** Una entrada del `search_path`, ya validada para poder interpolarla. */
const assertSearchPathEntry = (entry: string): string => {
  if (!VALID_ENTRY.test(entry)) {
    throw new RangeError(
      `entrada de search_path inválida: "${entry}". Se espera un identificador simple en minúsculas, como "catalog_articles" o "public".`,
    );
  }

  return entry;
};

/**
 * El canal de acceso a PostgreSQL del adaptador: el pool más la transacción abierta.
 *
 * Los puertos no reciben un handle de transacción, así que el cliente activo viaja por
 * `AsyncLocalStorage`: un repositorio consulta la sesión y queda adentro de la
 * transacción que abrió otro —o el host, si la sesión es ajena—, sin tocar el contrato
 * de los puertos (S1, S5). Cada transacción tiene su propio cliente, así que dos
 * corridas concurrentes no se ven entre sí.
 *
 * Ninguna sentencia va directa al pool: fuera de una transacción, `query()` abre una
 * corta. Leer suelto dejaría cada consulta de un agregado en un instante distinto (S14).
 */
export default class PostgresSession implements SqlSession {
  private readonly connection: Pool;
  private readonly searchPath: readonly string[] | null;
  private readonly open = new AsyncLocalStorage<OpenTransaction>();
  /** El pool que `close()` cierra: sólo el que abrió `open`. */
  private owned: Pool | null;

  constructor(pool: Pool, options: PostgresSessionOptions = {}) {
    this.connection = pool;
    this.owned = null;
    this.searchPath =
      options.searchPath === undefined
        ? null
        : options.searchPath.map(assertSearchPathEntry);
  }

  /**
   * Abre la sesión con un pool propio: la apertura a la base, en un solo lugar (S8).
   *
   * Es lo que usa un host que comparte una sesión entre motores: abre una vez, reparte la
   * sesión y cierra una vez. Abrir no conecta: `pg` abre la primera conexión con la
   * primera consulta.
   */
  static open(options: PostgresOpenOptions): PostgresSession {
    const pool = new Pool({
      connectionString: options.connectionString,
      ...(options.poolSize === undefined ? {} : { max: options.poolSize }),
      // El pool también resuelve los esquemas, para que el SQL suelto del host —y
      // `createSchema`, que corre sobre el pool— vea lo mismo que la sesión.
      ...(options.searchPath === undefined
        ? {}
        : {
            options: `-c search_path=${options.searchPath.join(",")}`,
          }),
    });

    const session = new PostgresSession(pool, {
      ...(options.searchPath === undefined
        ? {}
        : { searchPath: options.searchPath }),
    });

    session.owned = pool;

    return session;
  }

  /**
   * Cierra el pool, y sólo si lo abrió `open` (S6, S8).
   *
   * Una sesión sobre un pool prestado queda como estaba: cerrarlo no es de quien lo pidió
   * prestado. Cerrar dos veces no hace nada.
   */
  async close(): Promise<void> {
    const owned = this.owned;
    this.owned = null;
    await owned?.end();
  }

  /** El pool del llamador, para el SQL que no pasa por los puertos. */
  get pool(): Pool {
    return this.connection;
  }

  /** Si hay una transacción abierta en esta pila. */
  get inTransaction(): boolean {
    return this.open.getStore() !== undefined;
  }

  /**
   * Consulta el canal, en el cliente ambiente.
   *
   * Sin transacción abre una corta y vuelve a entrar: así una lectura suelta corre en un
   * instante propio y ninguna sentencia se escapa del cliente de la sesión.
   */
  async query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    const pending = this.open.getStore();

    if (pending === undefined) {
      return this.transaction(() => this.query<Row>(text, values));
    }

    const { client } = pending;

    return values === undefined
      ? client.query<Row>(text)
      : client.query<Row>(text, values as unknown[]);
  }

  /** Una lectura entera en una sola foto: `repeatable read` y de sólo lectura (S14). */
  snapshot<T>(work: () => Promise<T>): Promise<T> {
    return inSnapshot(this, work);
  }

  /**
   * Corre el trabajo en una transacción, o se une a la que ya está abierta (S1).
   *
   * Una transacción anidada se une: no hay handle que pasar por el puerto, así que dos
   * transacciones en la misma pila serían dos bases para el mismo trabajo. Se une sin
   * `SAVEPOINT`: una falla de adentro revierte la transacción entera, igual que en el
   * otro motor. El `begin`, el `commit` y el `rollback` son del que la abrió, y por eso
   * la anidada tampoco toca el `search_path`: lo decide el dueño de la transacción.
   *
   * El `finally` devuelve el cliente al pool aunque el `commit` falle, o el pool se queda
   * sin conexiones después de unos cuantos errores. Si el cierre no quedó limpio se
   * destruye con `release(true)` y el error original viaja como causa: quien llama
   * distingue una conexión rota de un rechazo del puerto (S16, S18).
   */
  async transaction<T>(
    work: () => Promise<T>,
    options: TransactionOptions = {},
  ): Promise<T> {
    if (this.open.getStore() !== undefined) {
      return work();
    }

    const client = await this.connection.connect();
    let opened = false;
    let workDone = false;
    let clean = false;

    try {
      await client.query(beginOf(options));
      opened = true;

      // `set local` y no `set`: dura la transacción y no queda pegado a la conexión que
      // vuelve al pool. Las entradas ya están validadas, así que interpolarlas no abre
      // una inyección: un identificador no se puede pasar como parámetro.
      if (this.searchPath !== null) {
        await client.query(
          `set local search_path to ${this.searchPath.join(", ")}`,
        );
      }

      const result = await this.open.run({ client }, work);
      workDone = true;

      await client.query("commit");
      clean = true;

      return result;
    } catch (error) {
      // Un rollback fallido no reemplaza al error que provocó el cierre.
      const rolledBack =
        opened &&
        (await client.query("rollback").then(
          () => true,
          () => false,
        ));

      // Si el commit llegó a intentarse, el estado del servidor es incierto: no se
      // reusa la conexión aunque el rollback haya contestado.
      clean = rolledBack && !workDone;

      if (!clean) {
        throw new PostgresTransactionCloseError(
          `la transacción ${closeStageOf(opened, workDone)}`,
          { cause: error },
        );
      }

      throw error;
    } finally {
      client.release(!clean);
    }
  }
}
