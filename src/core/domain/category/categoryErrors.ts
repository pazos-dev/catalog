import DomainError from "../shared/domainError.js";

/** Categoría con datos que violan sus invariantes. */
export class InvalidCategoryError extends DomainError {
  readonly code = "CATEGORY_INVALID";

  constructor(readonly reason: string) {
    super(`Categoría inválida: ${reason}`);
  }
}
