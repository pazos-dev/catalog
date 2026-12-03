import type Attribute from "../attribute/attribute.js";
import type Category from "../category/category.js";
import ArticleGuard from "./articleGuard.js";
import ArticleVariant, { type ArticleVariantData } from "./articleVariant.js";

/** Valor de un atributo en un artículo: qué atributo lo describe y qué dice. */
export type ArticleAttributeValue = {
  readonly attributeId: string;
  readonly value: string;
};

/**
 * Datos para construir un artículo, ya resueltos por el motor.
 *
 * `values` son los valores de los atributos que no crean variante y `variants`
 * las presentaciones comerciales: el motor completó antes lo que el llamador
 * omitió (ids, nombre y sku de cada variante, y la variante base de un artículo
 * sin ejes).
 */
export interface ArticleData {
  readonly id: string;
  readonly name: string;
  readonly category: Category;
  /** Las definiciones que la categoría declara, en su orden. */
  readonly attributes: readonly Attribute[];
  readonly values?: readonly ArticleAttributeValue[];
  readonly variants: readonly ArticleVariantData[];
}

/**
 * Tipo del artículo, derivado de su categoría: `variable` cuando algún atributo
 * declarado crea variantes, `simple` cuando ninguno lo hace.
 */
export type ArticleType = "simple" | "variable";

/**
 * Artículo del catálogo: pertenece a una categoría, lleva los valores de los
 * atributos que no crean variante y guarda en sus variantes el resto.
 *
 * Las definiciones de atributo las resuelve el motor desde la categoría, así que
 * los valores quedan completos y en el orden en que ella los declara. El tipo y
 * el reparto por variante salen de `Attribute.createsVariant`: no se informan.
 *
 * El constructor es la única puerta: si tenés un Article, es válido. Sin
 * mutadores: para cambiarlo se construye otro.
 */
export default class Article {
  private readonly _id: string;
  private readonly _name: string;
  private readonly _categoryId: string;
  private readonly _type: ArticleType;
  private readonly _attributes: readonly ArticleAttributeValue[];
  private readonly _variants: readonly ArticleVariant[];

  constructor({
    id,
    name,
    category,
    attributes,
    values = [],
    variants,
  }: ArticleData) {
    ArticleGuard.validId(id);
    ArticleGuard.validName(name);

    const declared = ArticleGuard.declaredAttributes(category, attributes);
    const fixedValues = ArticleGuard.articleValues(
      category.id,
      declared,
      values,
    );
    const builtVariants = Article.buildVariants(
      category.id,
      declared,
      variants,
    );

    this._id = id;
    this._name = name;
    this._categoryId = category.id;
    this._type = declared.some((attribute) => attribute.createsVariant)
      ? "variable"
      : "simple";
    // Copia congelada: quien construye ya no puede romper el invariante por atrás.
    this._attributes = Object.freeze(
      fixedValues.map((attribute) => Object.freeze({ ...attribute })),
    );
    this._variants = builtVariants;
  }

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  /** Id de la categoría a la que pertenece; se deriva de la categoría recibida. */
  get categoryId(): string {
    return this._categoryId;
  }

  /** Derivado de los atributos de la categoría: nunca se informa en la entrada. */
  get type(): ArticleType {
    return this._type;
  }

  /** Un valor por atributo fijo que declara la categoría, en su orden. */
  get attributes(): readonly ArticleAttributeValue[] {
    return this._attributes;
  }

  /** Las presentaciones comerciales del artículo: siempre al menos una. */
  get variants(): readonly ArticleVariant[] {
    return this._variants;
  }

  /**
   * Arma las variantes ordenando los valores de cada una como la categoría
   * declara sus ejes, y comprueba que el sku no se repita dentro del artículo.
   */
  private static buildVariants(
    declaredBy: string,
    declared: readonly Attribute[],
    variants: readonly ArticleVariantData[],
  ): readonly ArticleVariant[] {
    const given = ArticleGuard.variantData(variants);
    const built = given.map(
      (variant) =>
        new ArticleVariant(
          variant.id,
          variant.name,
          variant.sku,
          ArticleGuard.variantValues(
            declaredBy,
            `de la variante ${variant.sku}`,
            declared,
            variant.attributes,
          ),
        ),
    );

    return Object.freeze(ArticleGuard.distinctSkus(built));
  }
}
