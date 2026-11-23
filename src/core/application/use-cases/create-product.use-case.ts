import { Product, type CreateProductDto } from '../../domain/index.js';
import { CategoryRepository, InvalidProductError } from '../../domain/index.js';

/** Crea un producto solo si su categoría existe. */
export class CreateProductUseCase {
  readonly #categories: CategoryRepository;

  constructor(categories: CategoryRepository) {
    this.#categories = categories;
  }

  execute(dto: CreateProductDto): Product {
    const product = new Product(dto);

    if (this.#categories.findById(product.categoryId) === null) {
      throw InvalidProductError.categoryNotFound(product.categoryId);
    }

    return product;
  }
}
