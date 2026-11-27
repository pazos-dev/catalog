import type Category from "../../domain/category/category.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationOption from "../../domain/classification/classificationOption.js";
import type Product from "../../domain/product/product.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";

/** Valores que el producto lleva en sí y en sus variantes. */
const valuesOf = (product: Product): readonly ProductClassificationValue[] => [
  ...product.values,
  ...product.variants.flatMap((variant) => variant.values),
];

/** Predicados puros de la clasificación: no mutan ni consultan nada. */
export default class ClassificationRules {
  /** Verdadero cuando la clasificación declara esa opción. */
  static declaresOption(
    classification: Classification,
    optionId: string,
  ): boolean {
    return classification.declaresOption(optionId);
  }

  /** Verdadero cuando alguna categoría declara la clasificación. */
  static isDeclaredBy(
    categories: readonly Category[],
    classificationId: string,
  ): boolean {
    return categories.some((category) =>
      category.declaresClassification(classificationId),
    );
  }

  /** Verdadero cuando el cambio renombra una clasificación que una categoría declara. */
  static isRenameRefused(
    categories: readonly Category[],
    classification: Classification,
    name: string,
  ): boolean {
    return (
      name !== classification.name &&
      ClassificationRules.isDeclaredBy(categories, classification.id)
    );
  }

  /** Verdadero cuando el cambio quita una opción que algún producto usa. */
  static removesUsedOption(
    products: readonly Product[],
    classification: Classification,
    options: readonly ClassificationOption[],
  ): boolean {
    const kept = new Set(options.map((option) => option.id));

    return classification.options
      .filter((option) => !kept.has(option.id))
      .some((option) =>
        products.some((product) =>
          valuesOf(product).some(
            (value) =>
              value.classificationId === classification.id &&
              value.optionId === option.id,
          ),
        ),
      );
  }
}
