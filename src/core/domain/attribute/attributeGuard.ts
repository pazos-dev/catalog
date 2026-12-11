import { InvalidAttributeError } from "./attributeErrors.js";

/** Precondiciones del atributo. */
export default class AttributeGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidAttributeError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (name.trim() === "") {
      throw new InvalidAttributeError("el nombre no puede estar vacío");
    }
  }

  /**
   * Precondición de una lista de nombres de atributo, antes de cualquier E/S.
   *
   * El tipo se comprueba en runtime porque el paquete se consume también desde
   * JavaScript: una lista nula no es una lista vacía. El nombre en blanco de
   * cada atributo lo juzga el propio `Attribute` al construirse.
   */
  static validNames(names: readonly string[]): void {
    if (!Array.isArray(names)) {
      throw new InvalidAttributeError(
        "los nombres de atributo deben ser una lista",
      );
    }

    for (const name of names) {
      if (typeof name !== "string") {
        throw new InvalidAttributeError(
          "los nombres de atributo deben ser texto",
        );
      }
    }
  }
}
