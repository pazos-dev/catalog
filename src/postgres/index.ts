export { default as Postgres } from "./postgres.js";
export { assertSchemaName } from "./createSchema.js";
export type { CreateSchemaOptions } from "./createSchema.js";
export {
  PostgresConstraintError,
  PostgresSchemaMismatchError,
  PostgresStoreInconsistentError,
  PostgresTransactionCloseError,
} from "./postgresErrors.js";
// La base se publica con el adaptador: quien atrapa por clase necesita nombrarla.
export { default as InfrastructureError } from "../infrastructure/infrastructureError.js";
export { schemaStatements } from "./schema.js";
