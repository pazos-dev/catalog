import DomainError from "../shared/domainError.js";

/** Producto cuyos datos violan un invariante del dominio. */
export class InvalidProductError extends DomainError {
  readonly code = "PRODUCT_INVALID";

  constructor(readonly reason: string) {
    super(`Producto inválido: ${reason}`);
  }
}
