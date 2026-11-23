import type Product from "./product.js";

/** Puerto de persistencia de productos. */
export default abstract class ProductRepository {
  abstract findById(id: string): Product | null;

  abstract save(product: Product): void;
}
