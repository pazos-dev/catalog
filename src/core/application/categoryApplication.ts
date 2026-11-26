import Category from "../domain/category/category.js";
import type CategoryRepository from "../domain/category/categoryRepository.js";
import type ClassificationRepository from "../domain/classification/classificationRepository.js";
import { attributeKey } from "../domain/shared/attributeKey.js";
import { reservedAttributeKeys } from "./reservedAttributeKeys.js";
import {
  CategoryNotFoundError,
  ClassificationNotFoundError,
  EmptyAttributeKeyError,
  RepeatedClassificationNameError,
  ReservedClassificationNameError,
} from "./applicationErrors.js";

/** Datos de entrada para crear una categoría. */
export type CreateCategoryInput = {
  readonly id: string;
  readonly name: string;
  readonly classificationFieldIds?: readonly string[];
};

/** Operaciones de la categoría. */
export default class CategoryApplication {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
  ) {}

  create({ id, name, classificationFieldIds }: CreateCategoryInput): Category {
    const category = new Category(id, name, classificationFieldIds);

    this.validClassificationFields(category);

    this._categories.save(category);

    return category;
  }

  find(id: string): Category | null {
    return this._categories.findById(id);
  }

  /** Devuelve la categoría o falla si no existe. */
  require(id: string): Category {
    const category = this._categories.findById(id);

    if (category === null) {
      throw new CategoryNotFoundError(id);
    }

    return category;
  }

  /**
   * Exige que cada clasificación declarada exista, que su nombre deje una llave
   * usable, que esa llave no choque con un campo fijo del registro plano y que
   * ninguna repita la llave de otra: dos clasificaciones con la misma llave
   * colapsarían en el mismo atributo. La comparación usa la llave derivada del
   * nombre, así que "Marca", "marca" y "MARCA" cuentan como la misma; el
   * nombre guardado queda como se escribió.
   */
  private validClassificationFields(category: Category): void {
    const names = new Set<string>();

    for (const classificationId of category.classificationFieldIds) {
      const classification = this._classifications.findById(classificationId);

      if (classification === null) {
        throw new ClassificationNotFoundError(classificationId);
      }

      const key = attributeKey(classification.name);

      if (key === "") {
        throw new EmptyAttributeKeyError(category.id, classification.name);
      }
      if (reservedAttributeKeys.has(key)) {
        throw new ReservedClassificationNameError(
          category.id,
          classification.name,
          key,
        );
      }
      if (names.has(key)) {
        throw new RepeatedClassificationNameError(
          category.id,
          classification.name,
        );
      }

      names.add(key);
    }
  }
}
