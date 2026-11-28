import type Product from "../core/domain/product/product.js";
import type {
  ProductPage,
  ProductQuery,
} from "../core/domain/product/productQuery.js";
import ProductRepository from "../core/domain/product/productRepository.js";
import ProductFilterRules from "../core/domain/product/productFilterRules.js";

/** Guarda los productos en memoria. */
export default class InMemoryProductRepository extends ProductRepository {
  private readonly _items = new Map<string, Product>();

  override findById(id: string): Product | null {
    return this._items.get(id) ?? null;
  }

  override findAll(): readonly Product[] {
    return [...this._items.values()];
  }

  override search(query: ProductQuery): ProductPage {
    const matching = this.findAll().filter((product) =>
      ProductFilterRules.matchesFilter(product, query.filter),
    );
    const ordered = [...matching].sort((uno, otro) =>
      ProductFilterRules.compare(uno, otro, query.sort),
    );

    return {
      items: ordered.slice(
        query.page.offset,
        query.page.offset + query.page.limit,
      ),
      total: matching.length,
    };
  }

  override save(product: Product): void {
    this._items.set(product.id, product);
  }

  override saveIfUnchanged(previous: Product, next: Product): boolean {
    if (this._items.get(previous.id) !== previous) {
      return false;
    }

    this.save(next);

    return true;
  }

  override removeIfUnchanged(previous: Product): boolean {
    if (this._items.get(previous.id) !== previous) {
      return false;
    }

    this._items.delete(previous.id);

    return true;
  }
}
