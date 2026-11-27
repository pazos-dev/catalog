import CategoryApplication from "../core/application/categoryApplication.js";
import ClassificationApplication from "../core/application/classificationApplication.js";
import ProductCommands from "../core/application/productCommands.js";
import ProductQueries from "../core/application/productQueries.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type ClassificationRepository from "../core/domain/classification/classificationRepository.js";
import type ProductRepository from "../core/domain/product/productRepository.js";

/** Repositorios que la app aporta al motor. El motor no elige persistencia. */
export type CatalogEngineOptions = {
  categoryRepository: CategoryRepository;
  classificationRepository: ClassificationRepository;
  productRepository: ProductRepository;
};

/** Fachada del catálogo: arma la aplicación una vez por proceso. */
export default class CatalogEngine {
  readonly categories: CategoryApplication;
  readonly classifications: ClassificationApplication;
  readonly productCommands: ProductCommands;
  readonly productQueries: ProductQueries;

  constructor(options: CatalogEngineOptions) {
    this.categories = new CategoryApplication(
      options.categoryRepository,
      options.classificationRepository,
    );
    this.classifications = new ClassificationApplication(
      options.classificationRepository,
    );
    this.productCommands = new ProductCommands(
      options.categoryRepository,
      options.classificationRepository,
      options.productRepository,
    );
    this.productQueries = new ProductQueries(
      options.categoryRepository,
      options.classificationRepository,
      options.productRepository,
    );
  }
}
