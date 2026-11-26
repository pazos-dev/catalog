import ProductGuard from "./productGuard.js";
import type ProductClassificationValue from "./productValue.js";
import type ProductVariant from "./productVariant.js";

/**
 * Artículo del catálogo: pertenece a una categoría que define sus clasificaciones
 * y siempre tiene al menos una variante, que es lo que inventario puede vender.
 */
export default class Product {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly categoryId: string,
    readonly values: readonly ProductClassificationValue[],
    readonly variants: readonly ProductVariant[],
  ) {
    ProductGuard.validId(id);
    ProductGuard.validName(name);
    ProductGuard.validCategoryId(categoryId);
    ProductGuard.validVariants(variants);
    ProductGuard.validVariantValues(values, variants);
  }
}
