import type Category from "../category/category.js";
import type { ProductAttributeValue } from "./product.js";
import { InvalidProductError } from "./productErrors.js";

/** Precondiciones del producto. */
export default class ProductGuard {
  static validId(id: string): void {
    // El tipo se comprueba en runtime: un llamador sin tipos puede mandar `null`.
    if (typeof id !== "string" || id.trim() === "") {
      throw new InvalidProductError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (typeof name !== "string" || name.trim() === "") {
      throw new InvalidProductError("el nombre no puede estar vacío");
    }
  }

  /**
   * Valida los valores contra los atributos que declara la categoría y los
   * devuelve en el orden en que la categoría los declara: uno por atributo.
   */
  static validatedValues(
    category: Category,
    values: readonly ProductAttributeValue[],
  ): ProductAttributeValue[] {
    // Una lista nula no es una lista vacía: el tipo se mira en runtime.
    if (!Array.isArray(values)) {
      throw new InvalidProductError("los valores deben ser una lista");
    }

    const valuesByAttribute = new Map<string, string>();

    for (const { attributeId, value } of values) {
      if (attributeId.trim() === "") {
        throw new InvalidProductError(
          "el id del atributo no puede estar vacío",
        );
      }

      if (value.trim() === "") {
        throw new InvalidProductError(
          "el valor del atributo no puede estar vacío",
        );
      }

      if (!category.declaresAttribute(attributeId)) {
        throw new InvalidProductError(
          `el atributo ${attributeId} no lo declara la categoría ${category.id}`,
        );
      }

      if (valuesByAttribute.has(attributeId)) {
        throw new InvalidProductError(
          `el atributo ${attributeId} está repetido`,
        );
      }

      valuesByAttribute.set(attributeId, value);
    }

    return category.attributeIds.map((attributeId) => {
      const value = valuesByAttribute.get(attributeId);

      if (value === undefined) {
        throw new InvalidProductError(
          `falta el valor del atributo ${attributeId}`,
        );
      }

      return { attributeId, value };
    });
  }
}
