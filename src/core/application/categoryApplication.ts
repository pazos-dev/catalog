import Category from "../domain/category/category.js";
import type CategoryRepository from "../domain/category/categoryRepository.js";
import { CategoryNotFoundError } from "./applicationErrors.js";

/** Operaciones de la categoría. */
export default class CategoryApplication {
  constructor(private readonly _categories: CategoryRepository) {}

  create(
    id: string,
    name: string,
    classificationFieldIds: readonly string[] = [],
  ): Category {
    const category = new Category(id, name, classificationFieldIds);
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
}
