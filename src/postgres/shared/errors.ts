import InfrastructureError from "../../infrastructure/infrastructureError.js";

/**
 * Una restricción del esquema rechazó la escritura y no es un rechazo del puerto.
 *
 * Cubre la carrera que ganó el índice —el id del artículo, el id de una variante,
 * el sku, el resumen de la firma— y las claves foráneas que el adaptador no puede
 * nombrar como un rechazo de negocio (S18). La causa es el error del driver, así
 * que el `code` de PostgreSQL no se pierde.
 */
export class PostgresConstraintError extends InfrastructureError {
  readonly code = "POSTGRES_CONSTRAINT";
}

/**
 * El `search_path` del pool no es el esquema que se pidió reiniciar (S16, S18).
 *
 * Es una configuración que no coincide, no un argumento inválido: por eso no es un
 * `RangeError`. La comprobación corre antes del borrado, así que no se borró nada.
 */
export class PostgresSchemaMismatchError extends InfrastructureError {
  readonly code = "POSTGRES_SCHEMA_MISMATCH";
}

/**
 * Lo guardado no se puede reconstruir como agregado (S18).
 *
 * El esquema debería impedirlo —las claves foráneas de S13—, así que llegar acá
 * significa que la base quedó inconsistente por fuera del adaptador.
 */
export class PostgresStoreInconsistentError extends InfrastructureError {
  readonly code = "POSTGRES_STORE_INCONSISTENT";
}

/**
 * La transacción no cerró limpia y la conexión se destruyó (S16, S18).
 *
 * El `cause` es el error original —del `begin`, del `commit` o del `rollback`—: el
 * cierre incierto no puede tapar por qué falló la escritura.
 */
export class PostgresTransactionCloseError extends InfrastructureError {
  readonly code = "POSTGRES_TRANSACTION_CLOSE";
}
