import type Compatibility from "./compatibility.js";
import type Equipment from "./compatibilityEquipment.js";

/** Veredicto de un artículo frente a un equipo; no hay un tercero. */
export type CompatibilityVerdict = "included" | "excluded";

/**
 * Indica si el enunciado candidato le gana al que estaba ganando (S8).
 *
 * Gana el que exige más pares, porque un objetivo más largo es más preciso; a
 * igual cantidad gana el `exclude`. Sin ese desempate el veredicto dependería
 * del orden en que se declararon los enunciados.
 */
const beats = (candidate: Compatibility, current: Compatibility): boolean => {
  if (candidate.specificity !== current.specificity) {
    return candidate.specificity > current.specificity;
  }

  return candidate.effect === "exclude" && current.effect !== "exclude";
};

/**
 * Resuelve el veredicto de un artículo con los enunciados que lo declaran (S8).
 *
 * Devuelve `null` cuando ningún enunciado cubre el equipo: el artículo no se
 * pronuncia sobre ese equipo, que no es lo mismo que decir que no sirve.
 */
export const resolveVerdict = (
  statements: readonly Compatibility[],
  equipment: Equipment,
): CompatibilityVerdict | null => {
  let winner: Compatibility | null = null;

  for (const statement of statements) {
    if (!equipment.matches(statement)) {
      continue;
    }

    if (winner === null || beats(statement, winner)) {
      winner = statement;
    }
  }

  if (winner === null) {
    return null;
  }

  return winner.effect === "include" ? "included" : "excluded";
};
