import {
  CategoryApplication,
  ClassificationApplication,
  ProductApplication,
} from '../core/index.js';
import type {
  Category,
  CategoryRepository,
  Classification,
  ClassificationRepository,
  CreateCategoryDto,
  CreateClassificationDto,
  CreateProductDto,
  Product,
  ProductRepository,
} from '../core/index.js';
import {
  InMemoryCategoryRepository,
  InMemoryClassificationRepository,
  InMemoryProductRepository,
} from '../infrastructure/index.js';
import type { CatalogEngineOptions } from './dto/index.js';

/** Motor de catálogo. Se instancia una vez por app y se usa desde ahí. */
export class CatalogEngine {
  readonly #categories: CategoryRepository;
  readonly #classifications: ClassificationRepository;
  readonly #products: ProductRepository;

  constructor(options: CatalogEngineOptions = {}) {
    this.#categories = options.categoryRepository ?? new InMemoryCategoryRepository();
    this.#classifications = options.classificationRepository ?? new InMemoryClassificationRepository();
    this.#products = options.productRepository ?? new InMemoryProductRepository();
  }

  get categoryRepository(): CategoryRepository {
    return this.#categories;
  }

  get classificationRepository(): ClassificationRepository {
    return this.#classifications;
  }

  get productRepository(): ProductRepository {
    return this.#products;
  }

  createCategory(dto: CreateCategoryDto): Category {
    return CategoryApplication.create(dto, this.#categories);
  }

  findCategory(id: string): Category | null {
    return CategoryApplication.find(id, this.#categories);
  }

  createClassification(dto: CreateClassificationDto): Classification {
    return ClassificationApplication.create(dto, this.#classifications);
  }

  findClassification(id: string): Classification | null {
    return ClassificationApplication.find(id, this.#classifications);
  }

  createProduct(dto: CreateProductDto): Product {
    return ProductApplication.create(dto, this.#categories, this.#classifications, this.#products);
  }

  findProduct(id: string): Product | null {
    return ProductApplication.find(id, this.#products);
  }

  getProductClassifications(product: Product): readonly Classification[] {
    return ProductApplication.classifications(product, this.#categories, this.#classifications);
  }
}
