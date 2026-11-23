import ProductGuard from "./productGuard.js";
import type ProductClassificationValue from "./productValue.js";

/** Artículo del catálogo: pertenece a una categoría que define sus clasificaciones. */
export default class Product {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly categoryId: string,
    readonly values: readonly ProductClassificationValue[] = [],
  ) {
    ProductGuard.validId(id);
    ProductGuard.validName(name);
    ProductGuard.validCategoryId(categoryId);
  }
}
