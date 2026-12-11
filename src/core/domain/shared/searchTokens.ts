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
