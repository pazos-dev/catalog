import { DomainError } from '../../shared/errors/index.js';

/** Rechazo de un producto inválido o de una referencia que no existe. */
export class InvalidProductError extends DomainError {
  readonly code = 'PRODUCT_INVALID';

  private constructor(reason: string) {
    super(`Producto inválido: ${reason}`);
  }

  static blankId(): InvalidProductError {
    return new InvalidProductError('el id no puede estar vacío');
  }

  static blankName(): InvalidProductError {
    return new InvalidProductError('el nombre no puede estar vacío');
  }

  static blankCategoryId(): InvalidProductError {
    return new InvalidProductError('la categoría no puede estar vacía');
  }

  static categoryNotFound(categoryId: string): InvalidProductError {
    return new InvalidProductError(`no existe la categoría ${categoryId}`);
  }

  static classificationNotFound(classificationId: string): InvalidProductError {
    return new InvalidProductError(`no existe la clasificación ${classificationId}`);
  }

  static blankClassificationId(): InvalidProductError {
    return new InvalidProductError('la clasificación del valor no puede estar vacía');
  }

  static blankValue(field: string): InvalidProductError {
    return new InvalidProductError(`el valor de ${field} no puede estar vacío`);
  }

  static ambiguousValue(): InvalidProductError {
    return new InvalidProductError('el valor no puede traer opción y texto a la vez');
  }

  static emptyValue(): InvalidProductError {
    return new InvalidProductError('el valor debe traer una opción o un texto');
  }

  static classificationNotInCategory(classificationId: string): InvalidProductError {
    return new InvalidProductError(`la clasificación ${classificationId} no pertenece a la categoría`);
  }

  static duplicateValue(classificationId: string): InvalidProductError {
    return new InvalidProductError(`la clasificación ${classificationId} está repetida en los valores`);
  }

  static unknownOption(classificationId: string, optionId: string): InvalidProductError {
    return new InvalidProductError(
      `la opción ${optionId} no existe en la clasificación ${classificationId}`,
    );
  }
}
