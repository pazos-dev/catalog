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

  /** Una clasificación que crea variantes necesita al menos una opción. */
  static validVaries(
    varies: boolean,
    options: readonly ClassificationOption[],
  ): void {
    if (varies && options.length === 0) {
      throw new InvalidClassificationError(
        "una clasificación que crea variantes necesita al menos una opción",
      );
    }
  }
}
