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
}
