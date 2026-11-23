import type { CreateClassificationDto } from '../dto/index.js';
import { InvalidClassificationError } from '../errors/index.js';

/** Reglas de la clasificación. */
export class ClassificationRules {
  static assertValid(dto: CreateClassificationDto): void {
    if (dto.id.trim() === '') {
      throw InvalidClassificationError.blankId();
    }
    if (dto.name.trim() === '') {
      throw InvalidClassificationError.blankName();
    }
  }
}
