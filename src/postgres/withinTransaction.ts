import type { Pool, PoolClient } from "pg";

/** Traduce el error que cortó la escritura al rechazo que nombra el puerto. */
export type TransactionTranslator = (
  error: unknown,
  client: PoolClient,
) => Promise<unknown>;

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

    if (!rolledBack || translate === undefined) {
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
