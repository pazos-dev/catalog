import type Category from "../core/domain/category/category.js";
import CategoryRepository from "../core/domain/category/categoryRepository.js";

/** Guarda las categorías en memoria. */
export default class InMemoryCategoryRepository extends CategoryRepository {
  private readonly _items = new Map<string, Category>();

  override findById(id: string): Category | null {
    return this._items.get(id) ?? null;
  }

  override save(category: Category): void {
    this._items.set(category.id, category);
  }
}
