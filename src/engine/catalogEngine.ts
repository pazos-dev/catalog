import CategoryApplication from "../core/application/category/categoryApplication.js";
import ClassificationApplication from "../core/application/classification/classificationApplication.js";
import ProductCommands from "../core/application/product/productCommands.js";
import ProductQueries from "../core/application/product/productQueries.js";
import type { SkuPolicy } from "../core/application/product/skuPolicy.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import type ClassificationRepository from "../core/domain/classification/classificationRepository.js";
import type ProductRepository from "../core/domain/product/productRepository.js";

/** Repositorios que la app aporta al motor. El motor no elige persistencia. */
export type CatalogEngineOptions = {
  categoryRepository: CategoryRepository;
  classificationRepository: ClassificationRepository;
  productRepository: ProductRepository;
  /** Política que compone el sku cuando el llamador no lo informa. */
  readonly skuPolicy?: SkuPolicy;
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
      options.productRepository,
    );
    this.classifications = new ClassificationApplication(
      options.classificationRepository,
      options.categoryRepository,
      options.productRepository,
    );
    this.productCommands = new ProductCommands(
      options.categoryRepository,
      options.classificationRepository,
      options.productRepository,
      options.skuPolicy,
    );
    this.productQueries = new ProductQueries(
      options.categoryRepository,
      options.classificationRepository,
      options.productRepository,
    );
  }
}
