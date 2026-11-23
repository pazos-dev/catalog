import type { Product } from '../../core/domain/index.js';
import { ProductRepository } from '../../core/domain/index.js';

/** Guarda los productos en memoria. */
export class InMemoryProductRepository extends ProductRepository {
  readonly #items = new Map<string, Product>();

  override findById(id: string): Product | null {
    return this.#items.get(id) ?? null;
  }

  override save(product: Product): void {
    this.#items.set(product.id, product);
  }
}
