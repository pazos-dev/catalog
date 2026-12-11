import type { ArticleAttributeValue } from "./article.js";
import ArticleGuard from "./articleGuard.js";

/**
 * Variante tal como entra al dominio.
 *
 * El motor ya completó lo que el llamador omitió: el id, el nombre y el sku (y
 * la variante base de un artículo sin ejes), así que acá llegan siempre.
 */
export interface ArticleVariantData {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
  /** Un valor por atributo que crea variante, en el orden de la categoría. */
  readonly attributes: readonly ArticleAttributeValue[];
}

/**
 * Variante de un artículo: la presentación comercial concreta que se vende.
 *
 * Lleva su propio id, nombre y sku, y solo los valores de los atributos que crean
 * variante. El constructor es la única puerta: si tenés un ArticleVariant, es
 * válido.
 */
export default class ArticleVariant {
  private readonly _id: string;
  private readonly _name: string;
  private readonly _sku: string;
  private readonly _attributes: readonly ArticleAttributeValue[];

  constructor(
    id: string,
    name: string,
    sku: string,
    attributes: readonly ArticleAttributeValue[],
  ) {
    ArticleGuard.validVariant(id, name, sku);
    ArticleGuard.validVariantAttributes(attributes);

    this._id = id;
    this._name = name;
    this._sku = sku;
    // Copia congelada: quien construye ya no puede romper el invariante por atrás.
    this._attributes = Object.freeze(
      attributes.map((attribute) => Object.freeze({ ...attribute })),
    );
  }

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  /** Identificador comercial de la variante: único en el artículo y en el catálogo. */
  get sku(): string {
    return this._sku;
  }

  /** Un valor por atributo que crea variante, en el orden de la categoría. */
  get attributes(): readonly ArticleAttributeValue[] {
    return this._attributes;
  }
}
