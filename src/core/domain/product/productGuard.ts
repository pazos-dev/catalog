import type Category from "../category/category.js";
import {
  InvalidProductError,
  InvalidProductValueError,
  InvalidProductVariantError,
} from "./productErrors.js";
import type ProductClassificationValue from "./productValue.js";
import type ProductVariant from "./productVariant.js";

/** Precondiciones del producto. */
export default class ProductGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidProductError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (name.trim() === "") {
      throw new InvalidProductError("el nombre no puede estar vacío");
    }
  }

  static validCategoryId(categoryId: string): void {
    if (categoryId.trim() === "") {
      throw new InvalidProductError("la categoría no puede estar vacía");
    }
  }

  static validValues(
    values: readonly ProductClassificationValue[],
    category: Category,
  ): void {
    const seen = new Set<string>();

    for (const value of values) {
      if (!category.declaresClassification(value.classificationId)) {
        throw new InvalidProductValueError(
          `la categoría no declara la clasificación ${value.classificationId}`,
        );
      }
      if (seen.has(value.classificationId)) {
        throw new InvalidProductValueError(
          `la clasificación ${value.classificationId} está repetida`,
        );
      }
      seen.add(value.classificationId);
    }
  }

  /** Exige al menos una variante, identidad y sku únicos, y los mismos ejes. */
  static validVariants(variants: readonly ProductVariant[]): void {
    if (variants.length === 0) {
      throw new InvalidProductError(
        "el producto debe tener al menos una variante",
      );
    }

    const ids = new Set<string>();
    const skus = new Set<string>();
    let axes: string | null = null;

    for (const variant of variants) {
      if (ids.has(variant.id)) {
        throw new InvalidProductVariantError(
          `la variante ${variant.id} está repetida`,
        );
      }
      if (skus.has(variant.sku)) {
        throw new InvalidProductVariantError(
          `el sku ${variant.sku} está repetido`,
        );
      }
      ids.add(variant.id);
      skus.add(variant.sku);

      const covered = variant.values
        .map((value) => value.classificationId)
        .sort()
        .join(",");

      if (axes === null) {
        axes = covered;
        continue;
      }
      if (axes !== covered) {
        throw new InvalidProductVariantError(
          "todas las variantes deben cubrir los mismos ejes",
        );
      }
    }
  }

  /** Una clasificación describe el producto o varía entre variantes, nunca las dos. */
  static validVariantValues(
    values: readonly ProductClassificationValue[],
    variants: readonly ProductVariant[],
  ): void {
    const descriptive = new Set(values.map((value) => value.classificationId));

    for (const variant of variants) {
      for (const value of variant.values) {
        if (descriptive.has(value.classificationId)) {
          throw new InvalidProductValueError(
            `la clasificación ${value.classificationId} no puede estar en el producto y en sus variantes`,
          );
        }
      }
    }
  }
}
