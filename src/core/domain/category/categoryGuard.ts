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

  static validAttributeIds(attributeIds: readonly string[]): void {
    for (const attributeId of attributeIds) {
      if (attributeId.trim() === "") {
        throw new InvalidCategoryError(
          "los ids de atributo no pueden estar vacíos",
        );
      }
    }
  }
}
