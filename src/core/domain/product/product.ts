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
    /** Instante de creación en ISO-8601; una actualización conserva el original. */
    readonly createdAt: string = new Date().toISOString(),
    /** Instante de la última escritura en ISO-8601. */
    readonly updatedAt: string = createdAt,
  ) {
    ProductGuard.validId(id);
    ProductGuard.validCreatedAt(createdAt);
    ProductGuard.validUpdatedAt(updatedAt);
    ProductGuard.validName(name);
    ProductGuard.validCategoryId(categoryId);
    ProductGuard.validVariants(variants);
    ProductGuard.validVariantValues(values, variants);
  }
}
