import { DomainError } from '../../shared/errors/index.js';

/** Rechazo de una categoría inválida. */
export class InvalidCategoryError extends DomainError {
  readonly code = 'CATEGORY_INVALID';

  private constructor(reason: string) {
    super(`Categoría inválida: ${reason}`);
  }

  static blankId(): InvalidCategoryError {
    return new InvalidCategoryError('el id no puede estar vacío');
  }

  static blankName(): InvalidCategoryError {
    return new InvalidCategoryError('el nombre no puede estar vacío');
  }

  static blankClassificationId(): InvalidCategoryError {
    return new InvalidCategoryError('los ids de clasificación no pueden estar vacíos');
  }
}
