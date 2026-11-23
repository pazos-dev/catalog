import {
  InvalidProductError,
  Product,
  ProductRules,
  type CategoryRepository,
  type Classification,
  type ClassificationRepository,
  type CreateProductDto,
  type ProductRepository,
} from '../../domain/index.js';

/** Casos de uso del producto. */
export class ProductApplication {
  static create(
    dto: CreateProductDto,
    categories: CategoryRepository,
    products: ProductRepository,
  ): Product {
    const product = new Product(dto);

    if (categories.findById(product.categoryId) === null) {
      throw InvalidProductError.categoryNotFound(product.categoryId);
    }

    products.save(product);

    return product;
  }

  static find(id: string, products: ProductRepository): Product | null {
    return products.findById(id);
  }

  /** Clasificaciones que su categoría habilita, resueltas contra el repositorio. */
  static classifications(
    product: Product,
    categories: CategoryRepository,
    classifications: ClassificationRepository,
  ): readonly Classification[] {
    const category = categories.findById(product.categoryId);

    if (category === null) {
      throw InvalidProductError.categoryNotFound(product.categoryId);
    }

    return ProductRules.buildClassifications(category, (id) => classifications.findById(id));
  }
}
