import type { Category } from '../../category/index.js';
import type { Classification } from '../../classification/index.js';
import type { CreateProductDto } from '../dto/index.js';
import { InvalidProductError } from '../errors/index.js';

/** Reglas del producto. */
export class ProductRules {
  static assertValid(dto: CreateProductDto): void {
    if (dto.id.trim() === '') {
      throw InvalidProductError.blankId();
    }
    if (dto.name.trim() === '') {
      throw InvalidProductError.blankName();
    }
    if (dto.categoryId.trim() === '') {
      throw InvalidProductError.blankCategoryId();
    }
  }

  /** Traduce los ids de clasificación de la categoría a clasificaciones reales. */
  static buildClassifications(
    category: Category,
    classifications: readonly Classification[],
  ): readonly Classification[] {
    return Object.freeze(
      category.classificationFieldIds.map((classificationId) => {
        const classification = classifications.find((item) => item.id === classificationId);

        if (classification === undefined) {
          throw InvalidProductError.classificationNotFound(classificationId);
        }

        return classification;
      }),
    );
  }
}
