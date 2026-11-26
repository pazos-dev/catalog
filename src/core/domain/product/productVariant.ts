import ProductVariantGuard from "./productVariantGuard.js";
import type ProductClassificationValue from "./productValue.js";

/** Unidad vendible del producto: un sku y los valores de sus ejes. */
export default class ProductVariant {
  constructor(
    readonly id: string,
    readonly sku: string,
    readonly values: readonly ProductClassificationValue[] = [],
  ) {
    ProductVariantGuard.validId(id);
    ProductVariantGuard.validSku(sku);
    ProductVariantGuard.validValues(values);
  }
}
