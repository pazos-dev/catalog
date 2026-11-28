import type Classification from "../../domain/classification/classification.js";
import type ClassificationOption from "../../domain/classification/classificationOption.js";
import type Product from "../../domain/product/product.js";
import type ProductVariant from "../../domain/product/productVariant.js";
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

/** Funciones puras del producto: no mutan ni consultan nada. */
export default class ProductRules {
  /** Verdadero cuando alguna variante del producto lleva ese sku. */
  static hasSku(product: Product, sku: string): boolean {
    return product.variants.some((variant) => variant.sku === sku);
  }

  /** Id del producto que lleva el sku en alguna variante; null si ninguno. */
  static skuOwner(products: readonly Product[], sku: string): string | null {
    return (
      products.find((product) => ProductRules.hasSku(product, sku))?.id ?? null
    );
  }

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

  /** Opciones declaradas por la clasificación, en el orden pedido; descarta las demás. */
  static declaredOptions(
    classification: Classification,
    optionIds: readonly string[],
  ): readonly ClassificationOption[] {
    const declared = new Map(
      classification.options.map((option) => [option.id, option] as const),
    );

    return optionIds.flatMap((optionId) => {
      const option = declared.get(optionId);

      return option === undefined ? [] : [option];
    });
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
}
