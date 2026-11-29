import type ProductVariant from "./productVariant.js";

/** Predicados puros del producto: no mutan ni consultan nada. */
export default class ProductRules {
  /** Combina los ejes de la variante en una llave canónica y ordenada. */
  static axisCombination(variant: ProductVariant): string {
    return variant.values
      .map(
        (value) =>
          `${value.classificationId}=${value.optionId ?? `text:${value.text}`}`,
      )
      .sort()
      .join("|");
  }

  /** Ejes que cubre la variante, en una llave canónica y ordenada. */
  static axisCoverage(variant: ProductVariant): string {
    return variant.values
      .map((value) => value.classificationId)
      .sort()
      .join(",");
  }

  /** Verdadero cuando el texto es un instante ISO-8601 que el motor puede ordenar. */
  static validInstant(instant: string): boolean {
    return instant.trim() !== "" && !Number.isNaN(Date.parse(instant));
  }

  /** Verdadero cuando ambas variantes cubren exactamente los mismos ejes. */
  static coversSameAxes(uno: ProductVariant, otro: ProductVariant): boolean {
    return ProductRules.axisCoverage(uno) === ProductRules.axisCoverage(otro);
  }
}
