import type Category from "../../domain/category/category.js";
import type Product from "../../domain/product/product.js";
import { attributeKey } from "../../domain/shared/attributeKey.js";
import { reservedAttributeKeys } from "../shared/reservedAttributeKeys.js";

/** Predicados puros de la categoría: no mutan ni consultan nada. */
export default class CategoryRules {
  /** Verdadero cuando la categoría declara esa clasificación. */
  static declaresClassification(
    category: Category,
    classificationId: string,
  ): boolean {
    return category.declaresClassification(classificationId);
  }

  /** Verdadero cuando el nombre deja una llave de atributo usable. */
  static hasUsableAttributeKey(name: string): boolean {
    return attributeKey(name) !== "";
  }

  /** Verdadero cuando la llave choca con un campo fijo del registro plano. */
  static isReservedAttributeKey(key: string): boolean {
    return reservedAttributeKeys.has(key);
  }

  /** Verdadero cuando otra clasificación de la categoría ya usa esa llave. */
  static isAttributeKeyUsed(keys: ReadonlySet<string>, key: string): boolean {
    return keys.has(key);
  }

  /** Verdadero cuando algún producto pertenece a la categoría. */
  static hasProducts(
    products: readonly Product[],
    categoryId: string,
  ): boolean {
    return products.some((product) => product.categoryId === categoryId);
  }
}
