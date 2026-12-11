/**
 * La posición de una página, tal como viaja dentro de un cursor (S4).
 *
 * Sin tokens la posición es `(nameFolded, id)`; con tokens es
 * `(matchScore, nameFolded, id)`, porque el orden arranca por coincidencias. El
 * `matchScore` nulo es lo que distingue un cursor de cada tipo: la aplicación usa
 * esa marca para rechazar el cursor de otra búsqueda (S11).
 */
export interface ArticleCursor {
  /** Cuántos tokens coincidían en el nombre; `null` si la búsqueda no tenía tokens. */
  readonly matchScore: number | null;
  /** El nombre plegado de la última fila entregada. */
  readonly nameFolded: string;
  readonly id: string;
}

/** El cursor es un arreglo de tres: score, nombre plegado e id. */
const isCursorPayload = (
  value: unknown,
): value is [number | null, string, string] =>
  Array.isArray(value) &&
  value.length === 3 &&
  (value[0] === null ||
    (typeof value[0] === "number" &&
      Number.isInteger(value[0]) &&
      value[0] >= 0)) &&
  typeof value[1] === "string" &&
  typeof value[2] === "string";

/**
 * El string opaco que el motor emite y el llamador sólo devuelve (S4).
 *
 * No es una API del llamador ni un identificador adivinable: es la posición que el
 * motor arma desde su propia fila, y quien la recibe la devuelve tal cual. Se
 * codifica como URI y no en base64 para no depender de un módulo de Node y para que
 * un nombre con cualquier carácter sobreviva al viaje.
 */
export const encodeArticleCursor = (cursor: ArticleCursor): string =>
  encodeURIComponent(
    JSON.stringify([cursor.matchScore, cursor.nameFolded, cursor.id]),
  );

/**
 * La posición que el cursor lleva adentro, o `null` si no se decodifica (S11).
 *
 * Devuelve `null` en lugar de lanzar: quién rechaza y con qué error es una decisión
 * de la aplicación —`InvalidCursorError`—, no del formato. Que un cursor sea, además,
 * del tipo que corresponde a la búsqueda tampoco se decide acá: eso necesita los
 * tokens pedidos, y los tiene la aplicación.
 */
export const decodeArticleCursor = (text: string): ArticleCursor | null => {
  const payload = decodePayload(text);

  if (!isCursorPayload(payload)) {
    return null;
  }

  return { matchScore: payload[0], nameFolded: payload[1], id: payload[2] };
};

/** El JSON que el cursor envuelve, o `undefined` si el string no es un cursor. */
const decodePayload = (text: string): unknown => {
  try {
    return JSON.parse(decodeURIComponent(text));
  } catch {
    return undefined;
  }
};
