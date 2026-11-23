import type Product from "../core/domain/product/product.js";
import ProductRepository from "../core/domain/product/productRepository.js";

/** Guarda los productos en memoria. */
export default class InMemoryProductRepository extends ProductRepository {
  private readonly _items = new Map<string, Product>();

  override findById(id: string): Product | null {
    return this._items.get(id) ?? null;
  }

  override save(product: Product): void {
    this._items.set(product.id, product);
  }
}
