import { InvalidArticleError } from "../../domain/article/articleErrors.js";

/** Un valor pedido por nombre de atributo: `attribute` es "Marca", no un id. */
export interface ArticleValueInput {
  readonly attribute: string;
  readonly value: string;
}

/**
 * Precondición de forma de la lista de valores, antes de cualquier E/S.
 *
 * Qué atributos declara la categoría, cuáles faltan y cuáles se repiten los
 * juzga el dominio al construir el artículo. El tipo se comprueba en runtime
 * porque el paquete se consume también desde JavaScript: una lista nula no es
 * una lista vacía y una parte que no es texto reventaría al buscar el atributo.
 */
export const validValueInputs = (
  values: readonly ArticleValueInput[],
): void => {
  if (!Array.isArray(values)) {
    throw new InvalidArticleError("los valores deben ser una lista");
  }

  for (const entry of values) {
    if (
      typeof entry?.attribute !== "string" ||
      typeof entry.value !== "string"
    ) {
      throw new InvalidArticleError(
        "cada valor debe traer el nombre del atributo y el valor como texto",
      );
    }
  }
};
