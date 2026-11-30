import type Classification from "../../domain/classification/classification.js";
import type ClassificationOption from "../../domain/classification/classificationOption.js";
import type Product from "../../domain/product/product.js";
import ProductClassificationValue from "../../domain/product/productValue.js";
import ProductVariant from "../../domain/product/productVariant.js";
import { attributeKey } from "../../domain/shared/attributeKey.js";

/** Eje de la grilla ya resuelto: su clasificación y las opciones que puede tomar. */
export type GridAxis = {
  readonly classificationId: string;
  readonly options: readonly ClassificationOption[];
};

/** Opción elegida de un eje: conserva la clasificación del eje que la declara. */
export type GridOption = {
  readonly classificationId: string;
  readonly option: ClassificationOption;
};

/** Una clasificación que varía, como eje de las combinaciones del producto. */
const axisOf = (classification: Classification): GridAxis => ({
  classificationId: classification.id,
  options: classification.options,
});

/** Funciones puras del producto: no mutan ni consultan nada. */
export default class ProductRules {
  /** Verdadero cuando alguna variante informa un valor para esa clasificación. */
  static isAxis(product: Product, classificationId: string): boolean {
    return product.variants.some((variant) =>
      variant.values.some(
        (value) => value.classificationId === classificationId,
      ),
    );
  }

  /** Opciones que las variantes usan en ese eje, sin repetir y en orden de aparición. */
  static usedOptionIds(
    product: Product,
    classificationId: string,
  ): readonly string[] {
    const optionIds = new Set<string>();

    for (const variant of product.variants) {
      for (const value of variant.values) {
        if (
          value.classificationId === classificationId &&
          value.optionId !== null
        ) {
          optionIds.add(value.optionId);
        }
      }
    }

    return [...optionIds];
  }

  /** Verdadero cuando la variante cubre la combinación: coinciden los ids de cada eje. */
  static coversCombination(
    variant: ProductVariant,
    combination: readonly GridOption[],
  ): boolean {
    return combination.every(({ classificationId, option }) =>
      variant.values.some(
        (value) =>
          value.classificationId === classificationId &&
          value.optionId === option.id,
      ),
    );
  }

  /** Producto cartesiano de los ejes: el primer eje varía más lento. */
  static gridCombinations(
    axes: readonly GridAxis[],
  ): readonly (readonly GridOption[])[] {
    return axes.reduce<readonly (readonly GridOption[])[]>(
      (combinations, axis) =>
        combinations.flatMap((combination) =>
          axis.options.map((option) => [
            ...combination,
            { classificationId: axis.classificationId, option },
          ]),
        ),
      [[]],
    );
  }

  /**
   * Combinaciones del cartesiano de las clasificaciones que varían: el primer eje
   * varía más lento. Sin clasificaciones devuelve una sola combinación vacía.
   */
  static variantCombinations(
    classifications: readonly Classification[],
  ): readonly (readonly GridOption[])[] {
    return ProductRules.gridCombinations(classifications.map(axisOf));
  }

  /**
   * Variantes que el producto crea: el cartesiano de las clasificaciones que
   * varían, o una sola variante con el sku semilla cuando ninguna varía.
   */
  static materializedVariants(
    productId: string,
    seedSku: string,
    classifications: readonly Classification[],
  ): readonly ProductVariant[] {
    if (classifications.length === 0) {
      return [new ProductVariant(productId, seedSku)];
    }

    return ProductRules.variantCombinations(classifications).map(
      (combination) => ProductRules.variantOf(productId, seedSku, combination),
    );
  }

  /**
   * Variante de una combinación: el id y el sku se derivan del producto y del
   * sku semilla, así el consumidor no los informa.
   */
  static variantOf(
    productId: string,
    seedSku: string,
    combination: readonly GridOption[],
  ): ProductVariant {
    const options = combination.map((gridOption) => gridOption.option);

    return new ProductVariant(
      ProductRules.variantId(productId, options),
      ProductRules.variantSku(seedSku, options),
      combination.map((gridOption) =>
        ProductClassificationValue.fromOption(
          gridOption.classificationId,
          gridOption.option.id,
        ),
      ),
    );
  }

  /** Sku de la variante: el de la base y la llave de cada opción elegida. */
  static variantSku(
    baseSku: string,
    options: readonly ClassificationOption[],
  ): string {
    return [
      baseSku,
      ...options.map((option) => attributeKey(option.name).toUpperCase()),
    ].join("-");
  }

  /** Id determinista de la variante: el del producto y los ids de sus opciones. */
  static variantId(
    productId: string,
    options: readonly ClassificationOption[],
  ): string {
    return `${productId}:${options.map((option) => option.id).join("+")}`;
  }

  /**
   * Sku semilla del producto: el de su primera variante sin las llaves de sus
   * opciones. Las llaves no llevan guiones, así que contar desde el final es
   * exacto.
   */
  static seedSku(product: Product): string {
    const [reference] = product.variants;
    const segments = reference?.sku.split("-") ?? [];
    const axes = reference?.values.length ?? 0;

    return segments.slice(0, segments.length - axes).join("-");
  }
}
