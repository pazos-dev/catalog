import {
  InvalidProductVariantError,
  InvalidProductValueError,
} from "./productErrors.js";
import type ProductClassificationValue from "./productValue.js";

/** Precondiciones de la variante. */
export default class ProductVariantGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidProductVariantError("el id no puede estar vacío");
    }
  }

  static validSku(sku: string): void {
    if (sku.trim() === "") {
      throw new InvalidProductVariantError("el sku no puede estar vacío");
    }
  }

  static validValues(values: readonly ProductClassificationValue[]): void {
    const seen = new Set<string>();

    for (const value of values) {
      if (seen.has(value.classificationId)) {
        throw new InvalidProductValueError(
          `la clasificación ${value.classificationId} está repetida`,
        );
      }
      seen.add(value.classificationId);
    }
  }
}
