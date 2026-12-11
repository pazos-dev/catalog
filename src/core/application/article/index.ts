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
  default as ArticleQueries,
  type ArticleCompatibility,
  type ArticleCompatibilityRequest,
  type ArticleSearchInput,
  type ArticleSearchItem,
  type ArticleSearchPage,
  type ArticleSearchResult,
} from "./articleQueries.js";
export type {
  ArticleValueInput,
  ArticleVariantInput,
} from "./articleValues.js";
