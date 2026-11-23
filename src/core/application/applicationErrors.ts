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

/** La clasificación pedida no existe. */
export class ClassificationNotFoundError extends ApplicationError {
  readonly code = "CLASSIFICATION_NOT_FOUND";

  constructor(readonly classificationId: string) {
    super(`No existe la clasificación ${classificationId}`);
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
