import {
  InvalidProductError,
  InvalidProductValueError,
  InvalidProductVariantError,
} from "./productErrors.js";
import ProductRules from "./productRules.js";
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

  static validCreatedAt(createdAt: string): void {
    if (!ProductRules.validInstant(createdAt)) {
      throw new InvalidProductError(
        `la fecha de creación ${createdAt} no es un instante válido`,
      );
    }
  }

  static validUpdatedAt(updatedAt: string): void {
    if (!ProductRules.validInstant(updatedAt)) {
      throw new InvalidProductError(
        `la fecha de modificación ${updatedAt} no es un instante válido`,
      );
    }
  }

  static validCategoryId(categoryId: string): void {
    if (categoryId.trim() === "") {
      throw new InvalidProductError("la categoría no puede estar vacía");
    }
  }

  /** Exige que la clasificación del valor no se repita y la registra. */
  static validUnrepeatedClassification(
    classificationId: string,
    seen: Set<string>,
  ): void {
    if (seen.has(classificationId)) {
      throw new InvalidProductValueError(
        `la clasificación ${classificationId} está repetida`,
      );
    }
    seen.add(classificationId);
  }

  /** Exige al menos una variante y una identidad por variante. */
  static validVariants(variants: readonly ProductVariant[]): void {
    ProductGuard.validVariantCount(variants);

    const reference = variants[0];
    const ids = new Set<string>();
    const skus = new Set<string>();
    const combinations = new Set<string>();

    for (const variant of variants) {
      ProductGuard.validVariantId(variant, ids);
      ProductGuard.validVariantSku(variant, skus);
      ProductGuard.validVariantCombination(variant, combinations);

      if (reference !== undefined) {
        ProductGuard.validVariantAxes(reference, variant);
      }
    }
  }

  /** Exige al menos una variante. */
  static validVariantCount(variants: readonly ProductVariant[]): void {
    if (variants.length === 0) {
      throw new InvalidProductError(
        "el producto debe tener al menos una variante",
      );
    }
  }

  /** Exige un id de variante único y lo registra. */
  static validVariantId(variant: ProductVariant, ids: Set<string>): void {
    if (ids.has(variant.id)) {
      throw new InvalidProductVariantError(
        `la variante ${variant.id} está repetida`,
      );
    }
    ids.add(variant.id);
  }

  /** Exige un sku único entre las variantes y lo registra. */
  static validVariantSku(variant: ProductVariant, skus: Set<string>): void {
    if (skus.has(variant.sku)) {
      throw new InvalidProductVariantError(
        `el sku ${variant.sku} está repetido`,
      );
    }
    skus.add(variant.sku);
  }

  /** Exige una combinación de ejes distinta por variante y la registra. */
  static validVariantCombination(
    variant: ProductVariant,
    combinations: Set<string>,
  ): void {
    const combination = ProductRules.axisCombination(variant);

    if (combinations.has(combination)) {
      throw new InvalidProductVariantError(
        `la combinación de ejes de la variante ${variant.id} está repetida`,
      );
    }
    combinations.add(combination);
  }

  /** Exige que toda variante cubra los ejes de la primera. */
  static validVariantAxes(
    reference: ProductVariant,
    variant: ProductVariant,
  ): void {
    if (!ProductRules.coversSameAxes(reference, variant)) {
      throw new InvalidProductVariantError(
        "todas las variantes deben cubrir los mismos ejes",
      );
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
