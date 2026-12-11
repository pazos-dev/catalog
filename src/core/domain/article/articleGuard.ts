import type Attribute from "../attribute/attribute.js";
import type Category from "../category/category.js";
import type { ArticleAttributeValue } from "./article.js";
import type ArticleVariant from "./articleVariant.js";
import type { ArticleVariantData } from "./articleVariant.js";
import { InvalidArticleError } from "./articleErrors.js";

/** Precondiciones del artículo y de sus variantes. */
export default class ArticleGuard {
  static validId(id: string): void {
    ArticleGuard.validText(id, "el id");
  }

  static validName(name: string): void {
    ArticleGuard.validText(name, "el nombre");
  }

  /** Una variante lleva id, nombre y sku propios, y ninguno puede estar vacío. */
  static validVariant(id: string, name: string, sku: string): void {
    ArticleGuard.validText(id, "el id de la variante");
    ArticleGuard.validText(name, "el nombre de la variante");
    ArticleGuard.validText(sku, "el sku de la variante");
  }

  /** La lista de valores ya resuelta de una variante, antes de copiarla. */
  static validVariantAttributes(
    attributes: readonly ArticleAttributeValue[],
  ): void {
    if (!Array.isArray(attributes)) {
      throw new InvalidArticleError(
        "los atributos de la variante deben ser una lista",
      );
    }
  }

  /**
   * Las definiciones que la categoría declara, en su orden.
   *
   * El motor las resuelve en el puerto; acá se comprueba que sean exactamente
   * las que la categoría declara, porque de ellas sale el reparto por
   * `createsVariant`.
   */
  static declaredAttributes(
    category: Category,
    attributes: readonly Attribute[],
  ): readonly Attribute[] {
    if (!Array.isArray(attributes)) {
      throw new InvalidArticleError("los atributos deben ser una lista");
    }

    const declared = category.attributeIds;

    if (attributes.length !== declared.length) {
      throw new InvalidArticleError(
        `la categoría ${category.id} declara ${declared.length} atributos y el artículo recibió ${attributes.length}`,
      );
    }

    return declared.map((attributeId, position) => {
      const attribute = attributes[position];

      if (attribute?.id !== attributeId) {
        throw new InvalidArticleError(
          `se esperaba el atributo ${attributeId} en la posición ${position} de la categoría ${category.id}`,
        );
      }

      return attribute;
    });
  }

  /** Los valores que se quedan en el artículo: los de los atributos fijos. */
  static articleValues(
    declaredBy: string,
    declared: readonly Attribute[],
    values: readonly ArticleAttributeValue[],
  ): ArticleAttributeValue[] {
    return ArticleGuard.partValues(
      declaredBy,
      "del artículo",
      declared,
      false,
      values,
    );
  }

  /** Los valores de una variante: los de los atributos que crean variante. */
  static variantValues(
    declaredBy: string,
    where: string,
    declared: readonly Attribute[],
    values: readonly ArticleAttributeValue[],
  ): ArticleAttributeValue[] {
    return ArticleGuard.partValues(declaredBy, where, declared, true, values);
  }

  /**
   * Las variantes recibidas: una lista y nunca vacía.
   *
   * Sin variantes no hay artículo: el motor no inventa combinaciones.
   */
  static variantData(
    variants: readonly ArticleVariantData[],
  ): readonly ArticleVariantData[] {
    if (!Array.isArray(variants)) {
      throw new InvalidArticleError("las variantes deben ser una lista");
    }

    if (variants.length === 0) {
      throw new InvalidArticleError(
        "el artículo necesita al menos una variante: el motor no inventa combinaciones",
      );
    }

    return variants;
  }

  /** El sku de una variante no se repite dentro del mismo artículo. */
  static distinctSkus(
    variants: readonly ArticleVariant[],
  ): readonly ArticleVariant[] {
    const skus = new Set<string>();

    for (const variant of variants) {
      if (skus.has(variant.sku)) {
        throw new InvalidArticleError(
          `el sku ${variant.sku} está repetido en el artículo`,
        );
      }

      skus.add(variant.sku);
    }

    return variants;
  }

  /**
   * Un texto obligatorio, comprobado en runtime.
   *
   * El paquete se consume también desde JavaScript: `null` y las listas nulas
   * tienen que fallar con el error del dominio, nunca con un `TypeError`.
   */
  private static validText(value: unknown, what: string): void {
    if (typeof value !== "string" || value.trim() === "") {
      throw new InvalidArticleError(`${what} no puede estar vacío`);
    }
  }

  /**
   * Un juego de valores de una parte del artículo, ordenado como la categoría
   * declara sus atributos: exactamente uno por atributo de esa parte.
   *
   * `creatingVariants` elige el lado: `false` deja los atributos fijos, `true`
   * los que abren variante. Un valor del otro lado es un error, igual que uno
   * repetido, uno vacío o uno de un atributo que la categoría no declara.
   */
  private static partValues(
    declaredBy: string,
    where: string,
    declared: readonly Attribute[],
    creatingVariants: boolean,
    values: readonly ArticleAttributeValue[],
  ): ArticleAttributeValue[] {
    if (!Array.isArray(values)) {
      // El mensaje de forma no nombra la parte: es el mismo en artículo y variante.
      throw new InvalidArticleError("los valores deben ser una lista");
    }

    const rejected = creatingVariants
      ? "no crea variantes: su valor va en el artículo"
      : "crea variantes: su valor va en la variante";
    const byId = new Map(
      declared.map((attribute) => [attribute.id, attribute]),
    );
    const given = new Map<string, string>();

    for (const { attributeId, value } of values) {
      ArticleGuard.validText(attributeId, "el id del atributo");
      ArticleGuard.validText(value, "el valor del atributo");

      const attribute = byId.get(attributeId);

      if (attribute === undefined) {
        throw new InvalidArticleError(
          `el atributo ${attributeId} no lo declara la categoría ${declaredBy}`,
        );
      }

      if (attribute.createsVariant !== creatingVariants) {
        throw new InvalidArticleError(`el atributo ${attributeId} ${rejected}`);
      }

      if (given.has(attributeId)) {
        throw new InvalidArticleError(
          `el atributo ${attributeId} está repetido`,
        );
      }

      given.set(attributeId, value);
    }

    return declared
      .filter((attribute) => attribute.createsVariant === creatingVariants)
      .map((attribute) => {
        const value = given.get(attribute.id);

        if (value === undefined) {
          // El artículo conserva su mensaje de siempre; solo la variante se nombra.
          throw new InvalidArticleError(
            `falta el valor del atributo ${attribute.id}${creatingVariants ? ` ${where}` : ""}`,
          );
        }

        return { attributeId: attribute.id, value };
      });
  }
}
