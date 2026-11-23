import type {
  CategoryRepository,
  ClassificationRepository,
  ProductRepository,
} from '../../core/index.js';

/** Dependencias que la app puede reemplazar al instanciar el motor. */
export interface CatalogEngineOptions {
  categoryRepository?: CategoryRepository;
  classificationRepository?: ClassificationRepository;
  productRepository?: ProductRepository;
}
