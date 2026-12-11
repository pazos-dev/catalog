/**
 * Pliega un texto para compararlo: minúsculas y sin acentos.
 *
 * Es la única regla de plegado del motor: la comparten el filtro y el orden de
 * la consulta de categorías. `"Peso neto"` queda `"peso neto"` y `"Tamaño"`
 * queda `"tamano"`.
 */
export const foldText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
