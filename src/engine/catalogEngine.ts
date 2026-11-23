import CategoryApplication from "../core/application/categoryApplication.js";
import ClassificationApplication from "../core/application/classificationApplication.js";
import ProductApplication from "../core/application/productApplication.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type ClassificationRepository from "../core/domain/classification/classificationRepository.js";
import type ProductRepository from "../core/domain/product/productRepository.js";
import {
  InMemoryCategoryRepository,
  InMemoryClassificationRepository,
  InMemoryProductRepository,
} from "../infrastructure/index.js";

/** Dependencias que la app puede reemplazar al instanciar el motor. */
export type CatalogEngineOptions = {
  categoryRepository?: CategoryRepository;
  classificationRepository?: ClassificationRepository;
  productRepository?: ProductRepository;
};

/** Fachada del catálogo: arma la aplicación una vez por proceso. */
export default class CatalogEngine {
  readonly categories: CategoryApplication;
  readonly classifications: ClassificationApplication;
  readonly products: ProductApplication;

  constructor(options: CatalogEngineOptions = {}) {
    this.categories = new CategoryApplication(
      options.categoryRepository ?? new InMemoryCategoryRepository(),
    );
    this.classifications = new ClassificationApplication(
      options.classificationRepository ??
        new InMemoryClassificationRepository(),
    );
    this.products = new ProductApplication(
      this.categories,
      this.classifications,
      options.productRepository ?? new InMemoryProductRepository(),
    );
  }
}
