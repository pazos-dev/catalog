import DomainError from "../shared/domainError.js";

/** Artículo cuyos datos violan un invariante del dominio. */
export class InvalidArticleError extends DomainError {
  readonly code = "ARTICLE_INVALID";

  constructor(readonly reason: string) {
    super(`Artículo inválido: ${reason}`);
  }
}
