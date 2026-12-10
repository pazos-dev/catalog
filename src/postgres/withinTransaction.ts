import type { Pool, PoolClient } from "pg";

import { PostgresTransactionCloseError } from "./postgresErrors.js";

/** Traduce el error que cortó la escritura al rechazo que nombra el puerto. */
export type TransactionTranslator = (
  error: unknown,
  client: PoolClient,
) => Promise<unknown>;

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

/**
 * Corre una transacción y cierra la conexión limpia (S16).
 *
 * Si el `begin`, el `commit` o el `rollback` fallan, la conexión no está en un
 * estado conocido: devolverla al pool dejaría que el próximo tome una transacción
 * abierta o abortada y commitee trabajo ajeno. En ese caso se destruye con
 * `release(true)`. El error del `rollback` tampoco puede tapar al original, que es
 * el que explica por qué falló la escritura.
 *
 * La traducción corre recién después del `rollback`, con la conexión todavía viva,
 * porque necesita consultar qué restricción rechazó. Si la traducción falla, se
 * propaga el error original: el diagnóstico no puede perderse.
 *
 * El cierre que no queda limpio sale como `PostgresTransactionCloseError` con el
 * error original como causa (S18): quien llama distingue una conexión rota de un
 * rechazo del puerto o de un bug del motor.
 */
export const runTransaction = async <T>(
  pool: Pool,
  begin: string,
  work: (client: PoolClient) => Promise<T>,
  translate?: TransactionTranslator,
): Promise<T> => {
  const client = await pool.connect();
  let opened = false;
  let workDone = false;
  let clean = false;

  try {
    await client.query(begin);
    opened = true;

    const result = await work(client);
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

    if (translate === undefined) {
      throw error;
    }

    throw await translate(error, client).catch(() => error);
  } finally {
    client.release(!clean);
  }
};

/**
 * La transacción de escritura: `begin` común, con traducción opcional del rechazo.
 */
const withinTransaction = <T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
  translate?: TransactionTranslator,
): Promise<T> => runTransaction(pool, "begin", work, translate);

export default withinTransaction;
