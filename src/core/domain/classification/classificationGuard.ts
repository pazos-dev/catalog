import { InvalidClassificationError } from "./classificationErrors.js";
import type ClassificationOption from "./classificationOption.js";

/** Precondiciones de la clasificación. */
export default class ClassificationGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidClassificationError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (name.trim() === "") {
      throw new InvalidClassificationError("el nombre no puede estar vacío");
    }
  }

  static validOptions(options: readonly ClassificationOption[]): void {
    const seen = new Set<string>();

    for (const option of options) {
      if (seen.has(option.id)) {
        throw new InvalidClassificationError(
          `la opción ${option.id} está repetida`,
        );
      }
      seen.add(option.id);
    }
  }
}
