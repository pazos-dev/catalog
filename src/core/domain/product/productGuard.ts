import type Category from "../category/category.js";
import {
  InvalidProductError,
  InvalidProductValueError,
} from "./productErrors.js";
import type ProductClassificationValue from "./productValue.js";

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
}
