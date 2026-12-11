export {
  default as ArticleCommands,
  type CreateArticleInput,
  type UpdateArticleExpectation,
  type UpdateArticleInput,
} from "./articleCommands.js";
export {
  AttributeNotFoundError,
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  ArticleStaleError,
  VariantNotFoundError,
} from "./articleErrors.js";
// El error de unicidad es de dominio: lo lanza el adaptador al guardar (S21).
export { SkuAlreadyExistsError } from "../../domain/article/articleErrors.js";
export {
  DEFAULT_COUNT_TTL_SECONDS,
  default as ArticleQueries,
  type ArticleCompatibility,
  type ArticleCompatibilityRequest,
  type ArticleSearchCounts,
  type ArticleSearchInput,
  type ArticleSearchItem,
  type ArticleSearchPage,
  type ArticleSearchResult,
} from "./articleQueries.js";
// El cursor es de la página, no de una consulta: lo comparten las dos búsquedas.
export { InvalidCursorError } from "../shared/invalidCursorError.js";
// El caché por defecto del motor: el llamador puede reemplazarlo o apagarlo (S8).
export { default as InMemoryArticleSearchCountCache } from "./inMemoryArticleSearchCountCache.js";
export {
  countCacheKeyOf,
  type default as ArticleSearchCountCache,
  type ArticleSearchCountCacheOptions,
} from "./articleSearchCountCache.js";
export type {
  ArticleValueInput,
  ArticleVariantInput,
} from "./articleValues.js";
