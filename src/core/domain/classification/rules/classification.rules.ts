import type { CreateClassificationDto, CreateClassificationOptionDto } from '../dto/index.js';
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

    const optionIds = new Set<string>();

    for (const option of dto.options ?? []) {
      ClassificationRules.assertValidOption(option);

      if (optionIds.has(option.id)) {
        throw InvalidClassificationError.duplicateOptionId(option.id);
      }

      optionIds.add(option.id);
    }
  }

  static assertValidOption(dto: CreateClassificationOptionDto): void {
    if (dto.id.trim() === '') {
      throw InvalidClassificationError.blankOptionId();
    }
    if (dto.name.trim() === '') {
      throw InvalidClassificationError.blankOptionName();
    }
  }
}
