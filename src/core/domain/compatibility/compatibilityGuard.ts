import type {
  CompatibilityEffect,
  CompatibilityValue,
} from "./compatibility.js";
import { InvalidCompatibilityError } from "./compatibilityErrors.js";

/** Precondiciones del enunciado de compatibilidad y del equipo que lo consulta. */
export default class CompatibilityGuard {
  static validId(id: string): void {
    // El tipo se comprueba en runtime: un llamador sin tipos puede mandar `null`.
    if (typeof id !== "string" || id.trim() === "") {
      throw new InvalidCompatibilityError("el id no puede estar vacío");
    }
  }

  static validArticleId(articleId: string): void {
    if (typeof articleId !== "string" || articleId.trim() === "") {
      throw new InvalidCompatibilityError(
        "el id del artículo no puede estar vacío",
      );
    }
  }

  static validEffect(effect: CompatibilityEffect): void {
    if (effect !== "include" && effect !== "exclude") {
      throw new InvalidCompatibilityError(
        `el efecto ${String(effect)} no es incluir ni excluir`,
      );
    }
  }

  /**
   * El objetivo: pares con forma, sin valores vacíos y un solo valor por atributo.
   *
   * Un artículo lleva un solo valor por atributo, así que un objetivo con el
   * mismo atributo dos veces no describe ningún equipo y se rechaza (S6). El
   * valor se mira recortado porque un valor en blanco no exige nada.
   */
  static validTarget(target: readonly CompatibilityValue[]): void {
    if (!Array.isArray(target)) {
      throw new InvalidCompatibilityError("el objetivo debe ser una lista");
    }

    const attributes = new Set<string>();

    for (const pair of target) {
      if (
        typeof pair?.attributeId !== "string" ||
        typeof pair.value !== "string"
      ) {
        throw new InvalidCompatibilityError(
          "cada par debe traer el id del atributo y el valor como texto",
        );
      }

      if (pair.attributeId.trim() === "") {
        throw new InvalidCompatibilityError(
          "el id del atributo no puede estar vacío",
        );
      }

      if (pair.value.trim() === "") {
        throw new InvalidCompatibilityError("el valor no puede estar vacío");
      }

      if (attributes.has(pair.attributeId)) {
        throw new InvalidCompatibilityError(
          `el atributo ${pair.attributeId} está repetido en el objetivo`,
        );
      }

      attributes.add(pair.attributeId);
    }
  }
}
