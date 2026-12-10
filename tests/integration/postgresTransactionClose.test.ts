import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { PostgresTransactionCloseError } from "../../src/postgres/index.js";
import PostgresSession from "../../src/postgres/session.js";
import { causeCodeOf, rejectionOf } from "./codeOf.js";
import {
  openHarness,
  pgConnectionString,
  type PostgresHarness,
} from "./postgresHarness.js";

describe("cierre de la transacción de escritura", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("close");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    // Una clave foránea diferida: el insert pasa y el commit es el que falla.
    await harness.pool.query(
      `create table deferred_probe (
         id int primary key,
         ref int,
         constraint deferred_probe_ref
           foreign key (ref) references deferred_probe (id) deferrable initially deferred
       )`,
    );
  });

  /** Un pool propio con una sola conexión, para mirar si vuelve o se destruye. */
  const openPool = (): Pool =>
    new Pool({
      connectionString: pgConnectionString(),
      options: `-c search_path=${harness.searchPath}`,
      max: 1,
    });

  it("destruye la conexión cuando el commit no cierra limpio", async () => {
    const pool = openPool();
    const removed = new Promise<void>((resolve) =>
      pool.once("remove", resolve),
    );
    const session = new PostgresSession(pool);
    let backend = 0;

    try {
      // El cierre fallido es una falla técnica con código estable, no un `Error`
      // pelado: la conexión se destruye y se conserva el error del commit (S18).
      const error = await rejectionOf(
        session.transaction(async () => {
          const { rows } = await session.query<{ pid: number }>(
            "select pg_backend_pid() as pid",
          );
          backend = rows[0]?.pid ?? 0;

          // El commit es el que choca con la referencia diferida: el error de la
          // sentencia no existe y el cierre queda en un estado incierto.
          await session.query(
            "insert into deferred_probe (id, ref) values (1, 999)",
          );
        }),
      );

      expect(error).toBeInstanceOf(PostgresTransactionCloseError);
      expect((error as { code?: string }).code).toBe(
        "POSTGRES_TRANSACTION_CLOSE",
      );
      expect(causeCodeOf(error)).toBe("23503");

      await removed;

      // Destruida, no devuelta al pool.
      expect(pool.totalCount).toBe(0);
      expect(pool.idleCount).toBe(0);

      // El backend ya no existe: no quedó una transacción abierta ni abortada.
      const { rows } = await harness.pool.query<{ pid: number }>(
        "select pid from pg_stat_activity where pid = $1",
        [backend],
      );

      expect(rows).toEqual([]);

      // El pool sigue sirviendo: la próxima consulta abre una conexión nueva.
      const probe = await session.query<{ one: number }>("select 1 as one");

      expect(probe.rows[0]?.one).toBe(1);
    } finally {
      await pool.end();
    }
  });

  it("devuelve la conexión al pool cuando el rollback cierra limpio", async () => {
    const pool = openPool();
    const session = new PostgresSession(pool);

    try {
      await expect(
        session.transaction(async () => {
          throw new Error("falla de prueba");
        }),
      ).rejects.toThrow("falla de prueba");

      expect(pool.totalCount).toBe(1);
      expect(pool.idleCount).toBe(1);
    } finally {
      await pool.end();
    }
  });
});
