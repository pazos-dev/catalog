import { foldText } from "./foldText.js";

/** Cuántos tokens se miran como máximo: el resto del texto se ignora (S1). */
export const MAX_SEARCH_TOKENS = 8;

/**
 * Los tokens de una búsqueda: plegados, sin vacíos, sin repetir y en el orden del
 * texto (S1).
 *
 * Es la única regla de tokenización del motor: la comparten los dos adaptadores y la
 * aplicación, que necesita los mismos tokens para la clave de la caché de conteos
 * (S8). Un texto vacío o en blanco no es un token vacío: es una búsqueda sin texto.
 */
export const searchTokens = (text: string | undefined): readonly string[] => {
  if (text === undefined) {
    return [];
  }

  const tokens: string[] = [];

  for (const piece of foldText(text).split(/\s+/)) {
    if (piece !== "" && !tokens.includes(piece)) {
      tokens.push(piece);
    }

    if (tokens.length === MAX_SEARCH_TOKENS) {
      break;
    }
  }

  return tokens;
};

/**
 * ¿La página se ordena por coincidencias? (S3, enmendada)
 *
 * Con un solo token el score es constante —todas las filas que pasan el filtro
 * valen 1—, así que ordenar por él no cambia el resultado y sí cambia el plan:
 * medido en el catálogo de prueba, 489 ms contra los 302 ms del recorrido por
 * nombre. Con dos o más tokens el score discrimina y el orden es el de la spec.
 */
export const ordersByMatchScore = (tokens: readonly string[]): boolean =>
  tokens.length > 1;

/**
 * Cuántos de esos tokens aparecen en el nombre ya plegado (S3).
 *
 * Es el `match_score` que ordena la página: un token entra como substring, sin
 * anclaje (S2), así que el score es una cuenta de coincidencias, no un ranking de
 * relevancia. Sin tokens vale cero.
 */
export const matchScoreOf = (
  foldedName: string,
  tokens: readonly string[],
): number => tokens.filter((token) => foldedName.includes(token)).length;
