import type Category from "../category/category.js";
import ProductGuard from "./productGuard.js";

/** Valor de un atributo en un producto: qué atributo lo describe y qué dice. */
export type ProductAttributeValue = {
  readonly attributeId: string;
  readonly value: string;
};

/**
 * Producto del catálogo: pertenece a una categoría y lleva los valores que lo
 * describen.
 *
 * Los atributos no se pasan: se deducen de los que declara la categoría, así que
 * siempre quedan completos y en el orden en que la categoría los declara.
 *
 * El constructor es la única puerta: si tenés un Product, es válido.
 * No tiene mutadores: para cambiarlo se construye otro.
 */
export default class Product {
  private readonly _id: string;
  private readonly _name: string;
  private readonly _categoryId: string;
  private readonly _attributes: readonly ProductAttributeValue[];

  constructor(
    id: string,
    name: string,
    category: Category,
    values: readonly ProductAttributeValue[] = [],
  ) {
    ProductGuard.validId(id);
    ProductGuard.validName(name);
    const attributes = ProductGuard.validatedValues(category, values);

    this._id = id;
    this._name = name;
    this._categoryId = category.id;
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

  /** Id de la categoría a la que pertenece; se deriva de la categoría recibida. */
  get categoryId(): string {
    return this._categoryId;
  }

  /** Un valor por atributo declarado por la categoría, en su orden. */
  get attributes(): readonly ProductAttributeValue[] {
    return this._attributes;
  }
}
