import { InvalidCategoryError } from "./categoryErrors.js";

/** Precondiciones de la categoría. */
export default class CategoryGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidCategoryError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (name.trim() === "") {
      throw new InvalidCategoryError("el nombre no puede estar vacío");
    }
  }

  static validClassificationIds(classificationIds: readonly string[]): void {
    for (const classificationId of classificationIds) {
      if (classificationId.trim() === "") {
        throw new InvalidCategoryError(
          "los ids de clasificación no pueden estar vacíos",
        );
      }
    }
  }
}
