import type { Product } from '../product.js';

/** Puerto de acceso a productos. */
export abstract class ProductRepository {
  abstract findById(id: string): Product | null;

  abstract save(product: Product): void;
}
