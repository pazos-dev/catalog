import type Product from "../core/domain/product/product.js";
import type {
  ProductFilter,
  ProductPage,
} from "../core/domain/product/productQuery.js";
import type ProductRepository from "../core/domain/product/productRepository.js";
import { foldText } from "../core/domain/shared/foldText.js";

/** Producto con su nombre ya plegado: se pliega una vez y se reusa. */
interface FoldedProduct {
  readonly product: Product;
  readonly key: string;
}

/** Orden por nombre plegado, con desempate final por id: páginas estables. */
const byFoldedName = (left: FoldedProduct, right: FoldedProduct): number => {
  if (left.key !== right.key) {
    return left.key < right.key ? -1 : 1;
  }

  if (left.product.id === right.product.id) {
    return 0;
  }

  return left.product.id < right.product.id ? -1 : 1;
};

/** Guarda los productos en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryProductRepository implements ProductRepository {
  private readonly stored = new Map<string, Product>();

  async findById(id: string): Promise<Product | null> {
    return this.stored.get(id) ?? null;
  }

  async save(product: Product): Promise<void> {
    this.stored.set(product.id, product);
  }

  async remove(id: string): Promise<void> {
    this.stored.delete(id);
  }

  async search(filter: ProductFilter): Promise<ProductPage> {
    const folded = filter.text === undefined ? null : foldText(filter.text);

    // Un solo plegado por producto: el filtro y el orden reusan la misma clave.
    const entries: FoldedProduct[] = [...this.stored.values()].map(
      (product) => ({ product, key: foldText(product.name) }),
    );

    // Copia ordenada: el orden guardado no cambia por consultar.
    const matches = entries
      .filter((entry) => folded === null || entry.key.includes(folded))
      .sort(byFoldedName);

    return {
      items: matches
        .slice(filter.offset, filter.offset + filter.limit)
        .map((entry) => entry.product),
      // Total del filtro completo, no el de la ventana devuelta.
      total: matches.length,
      // Sin filtro: cuántos productos hay en el catálogo.
      catalogTotal: this.stored.size,
    };
  }
}
