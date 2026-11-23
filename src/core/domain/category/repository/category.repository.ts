import type { Category } from '../category.js';

/** Puerto de acceso a categorías. El dominio no sabe dónde se guardan. */
export abstract class CategoryRepository {
  abstract findById(id: string): Category | null;

  abstract save(category: Category): void;
}
