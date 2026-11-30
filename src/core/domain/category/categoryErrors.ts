import DomainError from "../shared/domainError.js";

/** Categoría cuyos datos violan un invariante del dominio. */
export class InvalidCategoryError extends DomainError {
  readonly code = "CATEGORY_INVALID";

  constructor(readonly reason: string) {
    super(`Categoría inválida: ${reason}`);
  }
}
