import type { Pool, PoolClient } from "pg";

/** Una consulta de datos: la única que puede disparar el gancho. */
type Query = (text: string, values?: unknown[]) => Promise<unknown>;

/** Las sentencias de control de transacción no leen nada y no cuentan. */
const CONTROL = /^\s*(?:begin|commit|rollback)\b/i;

/**
 * El mismo pool, con una escritura metida en medio de la primera lectura (S14).
 *
 * Reproduce la carrera sin dormir procesos: cuando la lectura ya tiene su primera
 * respuesta —y, si corre en una foto, ya tomó el instante— corre `write` por otra
 * conexión y recién entonces la deja seguir. Una lectura que va entera en una foto
 * sigue viendo lo mismo; una que consulta suelto devuelve la mezcla de antes y
 * después, que es justo el estado que nunca existió.
 */
const racingPool = (pool: Pool, write: () => Promise<void>): Pool => {
  let fired = false;

  /** Corre una sola vez: lo que se prueba es un hueco, no una carrera larga. */
  const after = async (result: unknown): Promise<unknown> => {
    if (!fired) {
      fired = true;
      await write();
    }

    return result;
  };

  const racingQuery =
    (target: object, query: Query): Query =>
    async (text, values) => {
      const result = await query.call(target, text, values);

      return CONTROL.test(text) ? result : after(result);
    };

  /** Envuelve el pool y las conexiones que entrega: las dos formas de leer. */
  const racing = <T extends Pool | PoolClient>(target: T): T =>
    new Proxy(target, {
      get(object, property, receiver) {
        const value: unknown = Reflect.get(object, property, receiver);

        if (typeof value !== "function") {
          return value;
        }

        if (property === "query") {
          return racingQuery(object, value as Query);
        }

        if (property === "connect") {
          const connect = value as () => Promise<PoolClient>;

          return async () => racing(await connect.call(object));
        }

        return value.bind(object);
      },
    });

  return racing(pool);
};

export default racingPool;
