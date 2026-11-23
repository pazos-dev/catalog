import type { Category } from '../../core/domain/index.js';
import { CategoryRepository } from '../../core/domain/index.js';

/** Guarda las categorías en memoria. Sirve para pruebas y para arrancar. */
export class InMemoryCategoryRepository extends CategoryRepository {
  readonly #items = new Map<string, Category>();

  override findById(id: string): Category | null {
    return this.#items.get(id) ?? null;
  }

  override save(category: Category): void {
    this.#items.set(category.id, category);
  }
}
