import { InvalidArticleError } from "../../domain/article/articleErrors.js";

/** Un valor pedido por nombre de atributo: `attribute` es "Marca", no un id. */
export interface ArticleValueInput {
  readonly attribute: string;
  readonly value: string;
}

/**
 * Una variante pedida: id, nombre y sku opcionales y los valores de los
 * atributos que crean variante, también por nombre.
 *
 * Lo que no llega lo completa el motor, distinto en cada camino: en el alta
 * genera el id y el sku y el nombre hereda el del artículo; en la actualización
 * el `id` identifica la variante que ya existe y conserva su nombre, su sku y
 * sus valores, y sólo lo informado los reemplaza (S20).
 */
export interface ArticleVariantInput {
  readonly id?: string;
  readonly name?: string;
  readonly sku?: string;
  readonly values?: readonly ArticleValueInput[];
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

/** Un texto opcional: ausente lo completa el motor, presente tiene que ser texto. */
const validOptionalText = (value: string | undefined, what: string): void => {
  if (value !== undefined && typeof value !== "string") {
    throw new InvalidArticleError(`${what} debe ser texto`);
  }
};

/**
 * Precondición de forma de la lista de variantes, antes de cualquier E/S.
 *
 * Lo opcional solo se mira cuando está: `undefined` es "lo completa el motor" y
 * un `null` no es una omisión, así que se rechaza antes de generar nada. Los
 * valores de cada variante se validan con la misma regla que los del artículo.
 */
export const validVariantInputs = (
  variants: readonly ArticleVariantInput[],
): void => {
  if (!Array.isArray(variants)) {
    throw new InvalidArticleError("las variantes deben ser una lista");
  }

  for (const variant of variants) {
    if (typeof variant !== "object" || variant === null) {
      throw new InvalidArticleError("cada variante debe ser un objeto");
    }

    validOptionalText(variant.id, "el id de la variante");
    validOptionalText(variant.name, "el nombre de la variante");
    validOptionalText(variant.sku, "el sku de la variante");

    if (variant.values !== undefined) {
      validValueInputs(variant.values);
    }
  }
};
