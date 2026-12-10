import type { Pool, PoolClient } from "pg";

import { runTransaction } from "./withinTransaction.js";

/** La foto: todas las consultas ven el mismo instante y no pueden escribir. */
const BEGIN_SNAPSHOT =
  "begin transaction isolation level repeatable read read only";

/**
 * Corre una lectura entera en una sola foto (S14).
 *
 * Un agregado no vive en una fila: el padre y sus listas hijas son consultas
 * distintas. Leerlas sueltas sobre el pool deja que una escritura concurrente meta
 * el padre viejo con las listas nuevas —un estado que nunca existió, y en
 * compatibilidades el objetivo vacío cubre cualquier equipo—, así que la lectura va
 * en una transacción repetible de sólo lectura: todas las consultas ven el mismo
 * instante. La conexión se libera siempre, y si el cierre no fue limpio se destruye
 * en vez de volver al pool (S16).
 */
const withinSnapshot = async <T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> => runTransaction(pool, BEGIN_SNAPSHOT, work);

export default withinSnapshot;
