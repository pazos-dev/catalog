/**
 * Forma en que se comparan los textos del catálogo: minúsculas y sin acentos.
 * El resto se conserva, así "Réflex D90" queda "reflex d90".
 */
export const foldText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
