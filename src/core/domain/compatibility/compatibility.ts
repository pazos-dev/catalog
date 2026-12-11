import { foldText } from "../shared/foldText.js";
import CompatibilityGuard from "./compatibilityGuard.js";

/** Valor que describe a un equipo: qué atributo lo describe y qué dice. */
export type CompatibilityValue = {
  readonly attributeId: string;
  readonly value: string;
};

/** Efecto del enunciado: suma el artículo al equipo o lo deja afuera. */
export type CompatibilityEffect = "include" | "exclude";

/**
 * Clave con la que se compara un valor: plegado y sin espacios de los bordes.
 *
 * Es la única regla de comparación del agregado y la comparten el objetivo y el
 * equipo, en el motor y en el adaptador: `" Samsung "` y `"samsúng"` quedan
 * `"samsung"`. Sin el recorte, un espacio de más inventaría una incompatibilidad.
 */
export const comparableValue = (value: string): string =>
  foldText(value.trim());

/** Datos para construir un enunciado, ya resueltos por el motor. */
export interface CompatibilityData {
  readonly id: string;
  readonly articleId: string;
  readonly effect: CompatibilityEffect;
  /** Los pares que el equipo tiene que cumplir; vacío significa todos (S4). */
  readonly target?: readonly CompatibilityValue[];
}

/**
 * Enunciado de compatibilidad: qué equipos sirve un artículo (S1).
 *
 * Es un hecho del catálogo y no un campo del artículo: tiene su propio ciclo de
 * vida, se declara y se quita solo, y un artículo tiene tantos como equipos
 * distintos quiera cubrir (S5). El constructor es la única puerta: si tenés un
 * Compatibility, es válido. Sin mutadores: para cambiarlo se construye otro.
 */
export default class Compatibility {
  private readonly _id: string;
  private readonly _articleId: string;
  private readonly _effect: CompatibilityEffect;
  private readonly _target: readonly CompatibilityValue[];

  constructor({ id, articleId, effect, target = [] }: CompatibilityData) {
    CompatibilityGuard.validId(id);
    CompatibilityGuard.validArticleId(articleId);
    CompatibilityGuard.validEffect(effect);
    CompatibilityGuard.validTarget(target);

    this._id = id;
    this._articleId = articleId;
    this._effect = effect;
    // Copia congelada de los pares: quien construye ya no puede romper el objetivo
    // por atrás, y se copia antes de la primera espera de quien lo declara.
    this._target = Object.freeze(
      target.map((pair) => Object.freeze({ ...pair })),
    );
  }

  get id(): string {
    return this._id;
  }

  /** El artículo que declara: es el que sirve o el que no sirve. */
  get articleId(): string {
    return this._articleId;
  }

  get effect(): CompatibilityEffect {
    return this._effect;
  }

  /** Los pares que el equipo tiene que cumplir, en el orden declarado. */
  get target(): readonly CompatibilityValue[] {
    return this._target;
  }

  /**
   * Cuántos pares exige el objetivo.
   *
   * Es la especificidad con la que se desempata el veredicto (S8): más pares es
   * un enunciado más preciso.
   */
  get specificity(): number {
    return this._target.length;
  }
}
