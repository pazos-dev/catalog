/** Base de los errores de la capa de aplicación. */
export default abstract class ApplicationError extends Error {
  abstract readonly code: string;
}

/** La categoría pedida no existe. */
export class CategoryNotFoundError extends ApplicationError {
  readonly code = "CATEGORY_NOT_FOUND";

  constructor(readonly categoryId: string) {
    super(`No existe la categoría ${categoryId}`);
  }
}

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
    super(`El producto ${productId} cambió antes de guardar la variante nueva`);
  }
}

/** La clasificación pedida no existe. */
export class ClassificationNotFoundError extends ApplicationError {
  readonly code = "CLASSIFICATION_NOT_FOUND";

  constructor(readonly classificationId: string) {
    super(`No existe la clasificación ${classificationId}`);
  }
}

/** El nombre de la clasificación no deja ninguna llave de atributo usable. */
export class EmptyAttributeKeyError extends ApplicationError {
  readonly code = "ATTRIBUTE_KEY_EMPTY";

  constructor(
    readonly categoryId: string,
    readonly classificationName: string,
  ) {
    super(
      `El nombre de la clasificación ${classificationName} no deja ninguna llave de atributo en la categoría ${categoryId}`,
    );
  }
}

/** La categoría declara dos clasificaciones con el mismo nombre. */
export class RepeatedClassificationNameError extends ApplicationError {
  readonly code = "CLASSIFICATION_NAME_REPEATED";

  constructor(
    readonly categoryId: string,
    readonly classificationName: string,
  ) {
    super(
      `La categoría ${categoryId} declara dos veces la clasificación ${classificationName}`,
    );
  }
}

/** El nombre de la clasificación choca con un campo fijo del registro plano. */
export class ReservedClassificationNameError extends ApplicationError {
  readonly code = "CLASSIFICATION_NAME_RESERVED";

  constructor(
    readonly categoryId: string,
    readonly classificationName: string,
    readonly attributeKey: string,
  ) {
    super(
      `La clasificación ${classificationName} usa la llave reservada ${attributeKey} en la categoría ${categoryId}`,
    );
  }
}

/** La clasificación no declara la opción pedida. */
export class UnknownClassificationOptionError extends ApplicationError {
  readonly code = "CLASSIFICATION_OPTION_NOT_FOUND";

  constructor(
    readonly classificationId: string,
    readonly optionId: string,
  ) {
    super(
      `La clasificación ${classificationId} no declara la opción ${optionId}`,
    );
  }
}
