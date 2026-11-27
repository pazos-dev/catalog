import type Product from "../../domain/product/product.js";

/** Predicados puros del producto: no mutan ni consultan nada. */
export default class ProductRules {
  /** Verdadero cuando alguna variante informa un valor para esa clasificación. */
  static isAxis(product: Product, classificationId: string): boolean {
    return product.variants.some((variant) =>
      variant.values.some(
        (value) => value.classificationId === classificationId,
      ),
    );
  }
}
