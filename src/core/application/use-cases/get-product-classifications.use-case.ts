import type { Classification } from '../../domain/index.js';
import { CategoryRepository, InvalidProductError, ProductRules } from '../../domain/index.js';
import type { Product } from '../../domain/index.js';

/** Devuelve las clasificaciones que aplican a un producto, según su categoría. */
export class GetProductClassificationsUseCase {
  readonly #categories: CategoryRepository;

  constructor(categories: CategoryRepository) {
    this.#categories = categories;
  }

  execute(product: Product, classifications: readonly Classification[]): readonly Classification[] {
    const category = this.#categories.findById(product.categoryId);

    if (category === null) {
      throw InvalidProductError.categoryNotFound(product.categoryId);
    }

    return ProductRules.buildClassifications(category, classifications);
  }
}
