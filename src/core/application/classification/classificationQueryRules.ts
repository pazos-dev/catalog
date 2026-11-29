import { foldText } from "../../domain/shared/foldText.js";

/** Reglas puras de los listados de clasificaciones: ventana, texto y orden. */
export default class ClassificationQueryRules {
  /** Primera página. */
  static readonly defaultOffset = 0;
  /** Tamaño por defecto de la lista. */
  static readonly defaultLimit = 20;
  /** Tamaño máximo de la lista. */
  static readonly maxLimit = 100;

  /** Verdadero cuando la cantidad de elementos salteados es válida. */
  static validOffset(offset: number): boolean {
    return Number.isInteger(offset) && offset >= 0;
  }

  /** Verdadero cuando el tamaño de la lista está dentro del rango. */
  static validLimit(limit: number): boolean {
    return (
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= ClassificationQueryRules.maxLimit
    );
  }

  /** Verdadero cuando el nombre contiene el texto; vacío deja pasar todo. */
  static matchesText(name: string, text: string): boolean {
    const needle = foldText(text);

    return needle === "" || foldText(name).includes(needle);
  }

  /** Orden por nombre plegado con desempate por id. */
  static compareByName(
    uno: { readonly id: string; readonly name: string },
    otro: { readonly id: string; readonly name: string },
  ): number {
    const left = foldText(uno.name);
    const right = foldText(otro.name);

    if (left !== right) {
      return left < right ? -1 : 1;
    }

    return uno.id < otro.id ? -1 : uno.id > otro.id ? 1 : 0;
  }
}
