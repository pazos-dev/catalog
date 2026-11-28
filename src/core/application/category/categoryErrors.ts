import ApplicationError from "../shared/applicationError.js";

/** La ventana pedida para un listado de categorías no es válida. */
export class CategoryQueryWindowError extends ApplicationError {
  readonly code = "CATEGORY_QUERY_WINDOW_INVALID";

  constructor(
    readonly offset: number,
    readonly limit: number,
  ) {
    super(
      `La ventana del listado no es válida: offset ${offset}, límite ${limit}`,
    );
  }
}

/** La categoría pedida no existe. */
export class CategoryNotFoundError extends ApplicationError {
  readonly code = "CATEGORY_NOT_FOUND";

  constructor(readonly categoryId: string) {
    super(`No existe la categoría ${categoryId}`);
  }
}

/** La categoría todavía tiene productos y no se puede eliminar. */
export class CategoryInUseError extends ApplicationError {
  readonly code = "CATEGORY_IN_USE";

  constructor(readonly categoryId: string) {
    super(
      `No se puede eliminar la categoría ${categoryId} porque tiene productos`,
    );
  }
}

/** La categoría guardada cambió entre la lectura y la escritura. */
export class ConcurrentCategoryModificationError extends ApplicationError {
  readonly code = "CATEGORY_CONCURRENT_MODIFICATION";

  constructor(readonly categoryId: string) {
    super(`La categoría ${categoryId} cambió antes de guardar los cambios`);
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
