import { DomainError } from '../../shared/errors/index.js';

/** Rechazo de una clasificación inválida. */
export class InvalidClassificationError extends DomainError {
  readonly code = 'CLASSIFICATION_INVALID';

  private constructor(reason: string) {
    super(`Clasificación inválida: ${reason}`);
  }

  static blankId(): InvalidClassificationError {
    return new InvalidClassificationError('el id no puede estar vacío');
  }

  static blankName(): InvalidClassificationError {
    return new InvalidClassificationError('el nombre no puede estar vacío');
  }
}
