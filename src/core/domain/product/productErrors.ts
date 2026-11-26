import DomainError from "../shared/domainError.js";

/** Producto con datos que violan sus invariantes. */
export class InvalidProductError extends DomainError {
  readonly code = "PRODUCT_INVALID";

  constructor(readonly reason: string) {
    super(`Producto inválido: ${reason}`);
  }
}

/** Valor de clasificación con datos que violan sus invariantes. */
export class InvalidProductValueError extends DomainError {
  readonly code = "PRODUCT_VALUE_INVALID";

  constructor(readonly reason: string) {
    super(`Valor de clasificación inválido: ${reason}`);
  }
}

/** Variante con datos que violan sus invariantes. */
export class InvalidProductVariantError extends DomainError {
  readonly code = "PRODUCT_VARIANT_INVALID";

  constructor(readonly reason: string) {
    super(`Variante inválida: ${reason}`);
  }
}
