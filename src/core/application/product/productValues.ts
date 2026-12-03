import { InvalidProductError } from "../../domain/product/productErrors.js";

/** Un valor pedido por nombre de atributo: `attribute` es "Marca", no un id. */
export interface ProductValueInput {
  readonly attribute: string;
  readonly value: string;
}

/**
 * Precondición de la lista de valores, antes de cualquier E/S.
 *
 * Solo mira la forma: que sea una lista y que cada entrada traiga texto en sus
 * dos partes. Qué atributos declara la categoría, cuáles faltan y cuáles se
 * repiten los juzga el dominio al construir el producto: acá no se duplica
 * ninguna de esas reglas. El tipo se comprueba en runtime porque el paquete se
 * consume también desde JavaScript: una lista nula no es una lista vacía y una
 * parte que no es texto reventaría al recortarla o al buscar el atributo.
 */
export const validValueInputs = (
  values: readonly ProductValueInput[],
): void => {
  if (!Array.isArray(values)) {
    throw new InvalidProductError("los valores deben ser una lista");
  }

  for (const entry of values) {
    if (
      typeof entry?.attribute !== "string" ||
      typeof entry.value !== "string"
    ) {
      throw new InvalidProductError(
        "cada valor debe traer el nombre del atributo y el valor como texto",
      );
    }
  }
};
