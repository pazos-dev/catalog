import ApplicationError from "../shared/applicationError.js";

/** El producto pedido no existe. */
export class ProductNotFoundError extends ApplicationError {
  readonly code = "PRODUCT_NOT_FOUND";

  constructor(readonly productId: string) {
    super(`No existe el producto ${productId}`);
  }
}

/** La variante pedida no existe dentro del producto. */
export class ProductVariantNotFoundError extends ApplicationError {
  readonly code = "PRODUCT_VARIANT_NOT_FOUND";

  constructor(
    readonly productId: string,
    readonly variantId: string,
  ) {
    super(`No existe la variante ${variantId} del producto ${productId}`);
  }
}

/** El producto guardado cambió entre la lectura y la escritura. */
export class ConcurrentProductModificationError extends ApplicationError {
  readonly code = "PRODUCT_CONCURRENT_MODIFICATION";

  constructor(readonly productId: string) {
    super(`El producto ${productId} cambió antes de guardar los cambios`);
  }
}
