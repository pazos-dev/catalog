import type { Category } from '../../category/index.js';
import type { Classification } from '../../classification/index.js';
import type { CreateProductDto, ProductClassificationValueDto } from '../dto/index.js';
import { InvalidProductError } from '../errors/index.js';
import type { ProductClassificationValue } from '../value-objects/index.js';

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

    for (const value of dto.values ?? []) {
      ProductRules.assertValidValue(value);
    }
  }

  /** Exige clasificación no vacía y exactamente una de las dos cargas. */
  private static assertValidValue(dto: ProductClassificationValueDto): void {
    if (dto.optionId !== undefined && dto.text !== undefined) {
      throw InvalidProductError.ambiguousValue();
    }
    if (dto.optionId === undefined && dto.text === undefined) {
      throw InvalidProductError.emptyValue();
    }
    if (dto.optionId !== undefined) {
      ProductRules.assertValidValueInput(dto.classificationId, dto.optionId, 'optionId');
    }
    if (dto.text !== undefined) {
      ProductRules.assertValidValueInput(dto.classificationId, dto.text, 'text');
    }
  }

  static assertValidValueInput(
    classificationId: string,
    payload: string,
    field: 'optionId' | 'text',
  ): void {
    if (classificationId.trim() === '') {
      throw InvalidProductError.blankClassificationId();
    }
    if (payload.trim() === '') {
      throw InvalidProductError.blankValue(field);
    }
  }

  /** Exige valores de clasificaciones de la categoría, sin repetir y con opción declarada. */
  static assertValuesFitCategory(
    values: readonly ProductClassificationValue[],
    category: Category,
    findClassification: (id: string) => Classification | null,
  ): void {
    const seen = new Set<string>();

    for (const value of values) {
      if (!category.classificationFieldIds.includes(value.classificationId)) {
        throw InvalidProductError.classificationNotInCategory(value.classificationId);
      }
      if (seen.has(value.classificationId)) {
        throw InvalidProductError.duplicateValue(value.classificationId);
      }

      seen.add(value.classificationId);

      if (value.optionId !== null) {
        ProductRules.assertKnownOption(value.classificationId, value.optionId, findClassification);
      }
    }
  }

  /** Traduce los ids de clasificación de la categoría usando el buscador recibido. */
  static buildClassifications(
    category: Category,
    findClassification: (id: string) => Classification | null,
  ): readonly Classification[] {
    return Object.freeze(
      category.classificationFieldIds.map((classificationId) => {
        const classification = findClassification(classificationId);

        if (classification === null) {
          throw InvalidProductError.classificationNotFound(classificationId);
        }

        return classification;
      }),
    );
  }

  private static assertKnownOption(
    classificationId: string,
    optionId: string,
    findClassification: (id: string) => Classification | null,
  ): void {
    const classification = findClassification(classificationId);

    if (classification === null) {
      throw InvalidProductError.classificationNotFound(classificationId);
    }
    if (!classification.options.some((option) => option.id === optionId)) {
      throw InvalidProductError.unknownOption(classificationId, optionId);
    }
  }
}
