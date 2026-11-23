import type { CreateCategoryDto } from '../dto/index.js';
import { InvalidCategoryError } from '../errors/index.js';

/** Reglas de la categoría. */
export class CategoryRules {
  static assertValid(dto: CreateCategoryDto): void {
    if (dto.id.trim() === '') {
      throw InvalidCategoryError.blankId();
    }
    if (dto.name.trim() === '') {
      throw InvalidCategoryError.blankName();
    }

    for (const classificationFieldId of dto.classificationFieldIds ?? []) {
      if (classificationFieldId.trim() === '') {
        throw InvalidCategoryError.blankClassificationId();
      }
    }
  }
}
