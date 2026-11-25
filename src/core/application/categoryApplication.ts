import Category from "../domain/category/category.js";
import type CategoryRepository from "../domain/category/categoryRepository.js";
import type ClassificationRepository from "../domain/classification/classificationRepository.js";
import {
  CategoryNotFoundError,
  ClassificationNotFoundError,
  RepeatedClassificationNameError,
} from "./applicationErrors.js";

/** Normaliza un nombre para comparar etiquetas: sin bordes ni mayúsculas. */
const normalizeName = (name: string): string => name.trim().toLowerCase();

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
   * Exige que cada clasificación declarada exista y que ninguna repita el
   * nombre de otra: dos ejes con la misma etiqueta no son dos atributos. La
   * comparación ignora mayúsculas y espacios de borde; el nombre guardado queda
   * como se escribió.
   */
  private validClassificationFields(category: Category): void {
    const names = new Set<string>();

    for (const classificationId of category.classificationFieldIds) {
      const classification = this._classifications.findById(classificationId);

      if (classification === null) {
        throw new ClassificationNotFoundError(classificationId);
      }

      const normalizedName = normalizeName(classification.name);

      if (names.has(normalizedName)) {
        throw new RepeatedClassificationNameError(
          category.id,
          classification.name,
        );
      }

      names.add(normalizedName);
    }
  }
}
