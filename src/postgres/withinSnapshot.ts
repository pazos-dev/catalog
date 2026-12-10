import type { Pool, PoolClient } from "pg";

/**
 * Corre una lectura entera en una sola foto (S14).
 *
 * Un agregado no vive en una fila: el padre y sus listas hijas son consultas
 * distintas. Leerlas sueltas sobre el pool deja que una escritura concurrente meta
 * el padre viejo con las listas nuevas —un estado que nunca existió, y en
 * compatibilidades el objetivo vacío cubre cualquier equipo—, así que la lectura va
 * en una transacción repetible de sólo lectura: todas las consultas ven el mismo
 * instante. La conexión se libera siempre, y un error en el trabajo revierte antes
 * de propagarse.
 */
const withinSnapshot = async <T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const client = await pool.connect();

  try {
    await client.query(
      "begin transaction isolation level repeatable read read only",
    );
    const result = await work(client);
    await client.query("commit");

    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
};

export default withinSnapshot;
