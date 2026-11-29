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

/** El producto no tiene una única variante sin valores: no admite una grilla. */
export class ProductGridNotApplicableError extends ApplicationError {
  readonly code = "PRODUCT_GRID_NOT_APPLICABLE";

  constructor(readonly productId: string) {
    super(
      `El producto ${productId} no admite una grilla: se espera una única variante sin valores`,
    );
  }
}

/** Un eje de la grilla no informa ninguna opción. */
export class ProductGridAxisEmptyError extends ApplicationError {
  readonly code = "PRODUCT_GRID_AXIS_EMPTY";

  constructor(readonly classificationId: string) {
    super(`El eje de la grilla ${classificationId} no tiene opciones`);
  }
}

/** La grilla no declara ningún eje, así que no hay nada que generar. */
export class ProductGridEmptyError extends ApplicationError {
  readonly code = "PRODUCT_GRID_EMPTY";

  constructor(readonly productId: string) {
    super(`La grilla del producto ${productId} no declara ningún eje`);
  }
}

/** El eje no lo usan las variantes: la grilla suma opciones, nunca ejes. */
export class ProductGridAxisNotUsedError extends ApplicationError {
  readonly code = "PRODUCT_GRID_AXIS_NOT_USED";

  constructor(
    readonly productId: string,
    readonly classificationId: string,
  ) {
    super(
      `La grilla del producto ${productId} no usa el eje ${classificationId}`,
    );
  }
}

/** El sku ya lo lleva una variante de otro producto del catálogo. */
export class SkuInUseError extends ApplicationError {
  readonly code = "SKU_IN_USE";

  constructor(
    readonly sku: string,
    readonly productId: string,
  ) {
    super(`El sku ${sku} ya lo usa el producto ${productId}`);
  }
}

/** La política de sku no compuso un sku libre para el producto nuevo. */
export class SkuPolicyExhaustedError extends ApplicationError {
  readonly code = "SKU_POLICY_EXHAUSTED";

  constructor(
    readonly productName: string,
    readonly attempts: number,
  ) {
    super(
      `La política de sku no compuso un sku libre para ${productName} tras ${attempts} intentos`,
    );
  }
}

/** El producto guardado cambió entre la lectura y la escritura. */
export class ConcurrentProductModificationError extends ApplicationError {
  readonly code = "PRODUCT_CONCURRENT_MODIFICATION";

  constructor(readonly productId: string) {
    super(`El producto ${productId} cambió antes de guardar los cambios`);
  }
}

/** La cantidad de productos salteados de la página no es válida. */
export class ProductQueryOffsetError extends ApplicationError {
  readonly code = "PRODUCT_QUERY_OFFSET_INVALID";

  constructor(readonly offset: number) {
    super(`El offset ${offset} de la página no es un entero mayor o igual a 0`);
  }
}

/** El tamaño pedido de la página no es válido. */
export class ProductQueryLimitError extends ApplicationError {
  readonly code = "PRODUCT_QUERY_LIMIT_INVALID";

  constructor(
    readonly limit: number,
    readonly maxLimit: number,
  ) {
    super(`El límite ${limit} de la página debe estar entre 1 y ${maxLimit}`);
  }
}

/** El orden pedido no corresponde a un campo o sentido conocidos. */
export class ProductQuerySortError extends ApplicationError {
  readonly code = "PRODUCT_QUERY_SORT_INVALID";

  constructor(
    readonly field: string,
    readonly direction: string,
  ) {
    super(`El orden ${field} ${direction} no es válido`);
  }
}

/** Un filtro de la consulta no declara clasificación o criterio. */
export class ProductQueryFilterError extends ApplicationError {
  readonly code = "PRODUCT_QUERY_FILTER_INVALID";

  constructor(readonly detail: string) {
    super(`El filtro de la consulta no es válido: ${detail}`);
  }
}
