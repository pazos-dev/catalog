import type Category from "../category/category.js";
import type { ArticleAttributeValue } from "./article.js";
import { InvalidArticleError } from "./articleErrors.js";

/** Precondiciones del artículo. */
export default class ArticleGuard {
  static validId(id: string): void {
    // El tipo se comprueba en runtime: un llamador sin tipos puede mandar `null`.
    if (typeof id !== "string" || id.trim() === "") {
      throw new InvalidArticleError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (typeof name !== "string" || name.trim() === "") {
      throw new InvalidArticleError("el nombre no puede estar vacío");
    }
  }

  /** Valida los valores contra la categoría y los devuelve en su orden: uno por atributo. */
  static validatedValues(
    category: Category,
    values: readonly ArticleAttributeValue[],
  ): ArticleAttributeValue[] {
    // Una lista nula no es una lista vacía: el tipo se mira en runtime.
    if (!Array.isArray(values)) {
      throw new InvalidArticleError("los valores deben ser una lista");
    }

    const valuesByAttribute = new Map<string, string>();

    for (const { attributeId, value } of values) {
      if (attributeId.trim() === "") {
        throw new InvalidArticleError(
          "el id del atributo no puede estar vacío",
        );
      }

      if (value.trim() === "") {
        throw new InvalidArticleError(
          "el valor del atributo no puede estar vacío",
        );
      }

      if (!category.declaresAttribute(attributeId)) {
        throw new InvalidArticleError(
          `el atributo ${attributeId} no lo declara la categoría ${category.id}`,
        );
      }

      if (valuesByAttribute.has(attributeId)) {
        throw new InvalidArticleError(
          `el atributo ${attributeId} está repetido`,
        );
      }

      valuesByAttribute.set(attributeId, value);
    }

    return category.attributeIds.map((attributeId) => {
      const value = valuesByAttribute.get(attributeId);

      if (value === undefined) {
        throw new InvalidArticleError(
          `falta el valor del atributo ${attributeId}`,
        );
      }

      return { attributeId, value };
    });
  }
}
