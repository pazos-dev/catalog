import ApplicationError from "../shared/applicationError.js";

export class ProductNotFoundError extends ApplicationError {
  readonly code = "PRODUCT_NOT_FOUND";

  constructor(readonly productId: string) {
    super(`No existe el producto ${productId}`);
  }
}

export class ProductAlreadyExistsError extends ApplicationError {
  readonly code = "PRODUCT_ALREADY_EXISTS";

  constructor(readonly productId: string) {
    super(`Ya existe el producto ${productId}`);
  }
}

/** Un valor pide un atributo por nombre y ese atributo no existe en el motor. */
export class AttributeNotFoundError extends ApplicationError {
  readonly code = "ATTRIBUTE_NOT_FOUND";

  constructor(readonly attributeName: string) {
    super(`No existe el atributo ${attributeName}`);
  }
}
