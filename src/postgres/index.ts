export { default as Postgres } from "./postgres.js";
export { default as Catalog, DEFAULT_CATALOG_NAME } from "./catalog.js";
export type { CatalogBorrowedOptions, CatalogOpenOptions } from "./catalog.js";
export { assertCatalogName, assertSchemaName } from "./createSchema.js";
export type { CreateSchemaOptions } from "./createSchema.js";
export {
  MAX_CATALOG_NAME_LENGTH,
  catalogDomains,
  catalogSchemasOf,
  catalogSearchPath,
  schemaNameOf,
  schemaNamesOf,
  scriptsOf,
} from "./schemas/index.js";
export type { CatalogDomain, CatalogSchemas } from "./schemas/index.js";
export { default as PostgresSession, inSnapshot } from "./session.js";
export type {
  PostgresOpenOptions,
  PostgresSessionOptions,
  SqlSession,
  TransactionOptions,
} from "./session.js";
export {
  PostgresConstraintError,
  PostgresSchemaMismatchError,
  PostgresStoreInconsistentError,
  PostgresTransactionCloseError,
} from "./shared/index.js";
// La base se publica con el adaptador: quien atrapa por clase necesita nombrarla.
export { default as InfrastructureError } from "../infrastructure/infrastructureError.js";
