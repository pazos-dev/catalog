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

/** La clasificación pedida no existe. */
export class ClassificationNotFoundError extends ApplicationError {
  readonly code = "CLASSIFICATION_NOT_FOUND";

  constructor(readonly classificationId: string) {
    super(`No existe la clasificación ${classificationId}`);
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
