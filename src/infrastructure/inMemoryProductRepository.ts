import type Product from "../core/domain/product/product.js";
import type {
  ProductCategoryCount,
  ProductPage,
  ProductQuery,
} from "../core/domain/product/productQuery.js";
import ProductRepository from "../core/domain/product/productRepository.js";
import type ProductClassificationValue from "../core/domain/product/productValue.js";
import ProductFilterRules from "../core/domain/product/productFilterRules.js";

/** Guarda los productos en memoria. */
export default class InMemoryProductRepository extends ProductRepository {
  private readonly _items = new Map<string, Product>();

  override findById(id: string): Product | null {
    return this._items.get(id) ?? null;
  }

  /** Copia de los productos guardados: atajo de este adaptador, no del puerto. */
  findAll(): readonly Product[] {
    return [...this._items.values()];
  }

  override findOwnersOfSkus(skus: readonly string[]): readonly Product[] {
    const wanted = new Set(skus);
    const owners = new Map<string, Product>();

    for (const product of this._items.values()) {
      if (product.variants.some((variant) => wanted.has(variant.sku))) {
        owners.set(product.id, product);
      }
    }

    return [...owners.values()];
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

  override existsUsingCategory(categoryId: string): boolean {
    for (const product of this._items.values()) {
      if (product.categoryId === categoryId) {
        return true;
      }
    }

    return false;
  }

  override firstUsedOption(
    classificationId: string,
    optionIds: readonly string[],
  ): string | null {
    const wanted = new Set(optionIds);
    const uses = (values: readonly ProductClassificationValue[]) =>
      values.find(
        (value) =>
          value.classificationId === classificationId &&
          value.optionId !== null &&
          wanted.has(value.optionId),
      );

    for (const product of this._items.values()) {
      const used =
        uses(product.values) ??
        product.variants.map((variant) => uses(variant.values)).find(Boolean);

      if (used?.optionId != null) {
        return used.optionId;
      }
    }

    return null;
  }

  override countByCategory(): readonly ProductCategoryCount[] {
    const counts = new Map<string, number>();

    for (const product of this._items.values()) {
      counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    }

    return [...counts.entries()]
      .map(([categoryId, total]) => ({ categoryId, total }))
      .sort((uno, otro) =>
        uno.categoryId < otro.categoryId
          ? -1
          : uno.categoryId > otro.categoryId
            ? 1
            : 0,
      );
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
