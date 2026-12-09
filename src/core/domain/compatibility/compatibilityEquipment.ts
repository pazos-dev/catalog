import type Compatibility from "./compatibility.js";
import { comparableValue, type CompatibilityValue } from "./compatibility.js";
import CompatibilityGuard from "./compatibilityGuard.js";

/**
 * Equipo frente al que se resuelve un enunciado: los pares que lo describen.
 *
 * El equipo llega del llamador —un modelo, una marca, lo que el cliente dice
 * que tiene— y no es un artículo del catálogo: se pliega una sola vez por
 * consulta y se compara con la misma regla que el objetivo. Un equipo vacío no
 * describe nada, así que solo lo cubre un objetivo vacío.
 */
export default class Equipment {
  private readonly _folded: ReadonlyMap<string, string>;

  private constructor(folded: ReadonlyMap<string, string>) {
    this._folded = folded;
  }

  /**
   * Resuelve el equipo pedido: un valor por atributo, comparado plegado (S9).
   *
   * Valida con la misma regla que el objetivo: un equipo con el mismo atributo
   * dos veces no describe un equipo real y se rechaza antes de leer el puerto.
   */
  static from(values: readonly CompatibilityValue[]): Equipment {
    CompatibilityGuard.validTarget(values);

    const folded = new Map<string, string>();

    for (const pair of values) {
      folded.set(pair.attributeId, comparableValue(pair.value));
    }

    return new Equipment(folded);
  }

  /**
   * Indica si el enunciado cubre el equipo: todos sus pares coinciden (S3).
   *
   * Un objetivo vacío no pide ningún par y lo cubre cualquier equipo (S4).
   */
  matches(compatibility: Compatibility): boolean {
    return compatibility.target.every(
      (pair) =>
        this._folded.get(pair.attributeId) === comparableValue(pair.value),
    );
  }
}
