import Product from "../domain/product/product.js";
import ProductGuard from "../domain/product/productGuard.js";
import type ProductRepository from "../domain/product/productRepository.js";
import type ProductClassificationValue from "../domain/product/productValue.js";
import ProductVariant from "../domain/product/productVariant.js";
import type Category from "../domain/category/category.js";
import type Classification from "../domain/classification/classification.js";
import type CategoryApplication from "./categoryApplication.js";
import type ClassificationApplication from "./classificationApplication.js";
import { attributeKey } from "../domain/shared/attributeKey.js";
import {
  ClassificationNotFoundError,
  ProductNotFoundError,
  ProductVariantNotFoundError,
  UnknownClassificationOptionError,
} from "./applicationErrors.js";

/** Datos de entrada para crear un producto con su variante base. */
export type CreateProductInput = {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  /** Sku de la variante base: el producto no puede existir sin una variante. */
  readonly sku: string;
  /** Valores de las clasificaciones que describen el producto entero. */
  readonly values?: readonly ProductClassificationValue[];
};

/** Atributo del producto: la clasificación resuelta y el valor elegido. */
export type ProductAttribute = {
  readonly classificationId: string;
  readonly classificationName: string;
  /** Nombre de la opción elegida o texto libre; null si no se informó. */
  readonly value: string | null;
};

/** Variante del producto con sus ejes ya resueltos. */
export type ProductVariantDescription = {
  readonly id: string;
  readonly sku: string;
  /** Un atributo por eje, en el orden en que la categoría los declara. */
  readonly attributes: readonly ProductAttribute[];
};

/** Vista del producto con sus clasificaciones y sus variantes resueltas. */
export type ProductDescription = {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  /**
   * Un atributo por clasificación que declare la categoría, en el orden en que
   * la categoría las declara. El id identifica y el nombre etiqueta: si la
   * clasificación se renombra, el id sigue siendo la referencia estable.
   */
  readonly attributes: readonly ProductAttribute[];
  /** Una entrada por variante, en el orden en que se guardaron. */
  readonly variants: readonly ProductVariantDescription[];
};

/**
 * Registro plano del producto: los campos fijos más una llave por clasificación
 * derivada de su nombre ("Marca" queda "marca", "Peso neto" queda "pesoNeto").
 */
export type FlatProduct = {
  readonly id: string;
  readonly name: string;
  /** Nombre de la categoría del producto. */
  readonly category: string;
  readonly [attribute: string]: string | null;
};

/** Lo que la aplicación resuelve de un producto antes de darle forma. */
type ProductProjection = {
  readonly product: Product;
  readonly category: Category;
  readonly attributes: readonly ProductAttribute[];
  readonly variants: readonly ProductVariantDescription[];
};

/** Operaciones del producto. */
export default class ProductApplication {
  constructor(
    private readonly _categories: CategoryApplication,
    private readonly _classifications: ClassificationApplication,
    private readonly _products: ProductRepository,
  ) {}

  /** Crea el producto junto con su variante base, que lleva el id del producto. */
  create({
    id,
    name,
    categoryId,
    sku,
    values = [],
  }: CreateProductInput): Product {
    const product = new Product(id, name, categoryId, values, [
      new ProductVariant(id, sku),
    ]);
    const category = this._categories.require(product.categoryId);

    ProductGuard.validValues(product.values, category);
    this.validOptions(product.values);

    for (const variant of product.variants) {
      ProductGuard.validValues(variant.values, category);
      this.validOptions(variant.values);
    }

    this._products.save(product);

    return product;
  }

  find(id: string): Product | null {
    return this._products.findById(id);
  }

  /** Devuelve el producto con sus clasificaciones y variantes ya resueltas. */
  describe(id: string): ProductDescription {
    const { product, attributes, variants } = this.project(id);

    return {
      id: product.id,
      name: product.name,
      categoryId: product.categoryId,
      attributes,
      variants,
    };
  }

  /** Aplana el producto a un registro de llaves derivadas del nombre. */
  flatten(id: string): FlatProduct {
    const { product, category, attributes } = this.project(id);
    const values: Record<string, string | null> = {};

    for (const attribute of attributes) {
      values[attributeKey(attribute.classificationName)] = attribute.value;
    }

    return {
      id: product.id,
      name: product.name,
      category: category.name,
      ...values,
    };
  }

  /** Aplana una variante: los datos del producto, su sku y los valores de sus ejes. */
  flattenVariant(id: string, variantId: string): FlatProduct {
    const { product, category, attributes, variants } = this.project(id);
    const variant = variants.find((candidate) => candidate.id === variantId);

    if (variant === undefined) {
      throw new ProductVariantNotFoundError(id, variantId);
    }

    const values: Record<string, string | null> = {};

    for (const attribute of attributes) {
      values[attributeKey(attribute.classificationName)] = attribute.value;
    }

    for (const attribute of variant.attributes) {
      values[attributeKey(attribute.classificationName)] = attribute.value;
    }

    return {
      id: product.id,
      name: product.name,
      category: category.name,
      sku: variant.sku,
      ...values,
    };
  }

  /** Devuelve el producto o falla si no existe. */
  private require(id: string): Product {
    const product = this._products.findById(id);

    if (product === null) {
      throw new ProductNotFoundError(id);
    }

    return product;
  }

  /** Devuelve la clasificación o falla si no existe. */
  private requireClassification(classificationId: string): Classification {
    const classification = this._classifications.find(classificationId);

    if (classification === null) {
      throw new ClassificationNotFoundError(classificationId);
    }

    return classification;
  }

  /** Resuelve categoría, atributos y variantes una sola vez para las proyecciones. */
  private project(id: string): ProductProjection {
    const product = this.require(id);
    const category = this._categories.require(product.categoryId);
    const attributes: ProductAttribute[] = [];
    const axes: string[] = [];

    for (const variant of product.variants) {
      for (const value of variant.values) {
        this.requireClassification(value.classificationId);
      }
    }

    for (const classificationId of category.classificationFieldIds) {
      const classification = this.requireClassification(classificationId);
      const value = product.values.find(
        (candidate) => candidate.classificationId === classificationId,
      );

      if (this.isAxis(product, classificationId)) {
        axes.push(classificationId);
      }

      attributes.push({
        classificationId: classification.id,
        classificationName: classification.name,
        value: this.attributeValue(classification, value),
      });
    }

    const variants = product.variants.map((variant) => ({
      id: variant.id,
      sku: variant.sku,
      attributes: axes.map((classificationId) =>
        this.variantAttribute(classificationId, variant),
      ),
    }));

    return { product, category, attributes, variants };
  }

  /** Verdadero cuando alguna variante informa un valor para esa clasificación. */
  private isAxis(product: Product, classificationId: string): boolean {
    return product.variants.some((variant) =>
      variant.values.some(
        (value) => value.classificationId === classificationId,
      ),
    );
  }

  /** Atributo de una variante: el eje resuelto con el valor que esa variante lleva. */
  private variantAttribute(
    classificationId: string,
    variant: ProductVariant,
  ): ProductAttribute {
    const classification = this.requireClassification(classificationId);
    const value = variant.values.find(
      (candidate) => candidate.classificationId === classificationId,
    );

    return {
      classificationId: classification.id,
      classificationName: classification.name,
      value: this.attributeValue(classification, value),
    };
  }

  /** Exige que cada opción usada exista en su clasificación. */
  private validOptions(values: readonly ProductClassificationValue[]): void {
    for (const value of values) {
      if (value.optionId === null) {
        continue;
      }

      const classification = this._classifications.find(value.classificationId);

      if (
        classification === null ||
        !classification.declaresOption(value.optionId)
      ) {
        throw new UnknownClassificationOptionError(
          value.classificationId,
          value.optionId,
        );
      }
    }
  }

  /**
   * Resuelve el valor visible de un atributo: nombre de la opción elegida o el
   * texto libre. Sin valor informado devuelve null.
   */
  private attributeValue(
    classification: Classification,
    value: ProductClassificationValue | undefined,
  ): string | null {
    if (value === undefined) {
      return null;
    }

    const optionId = value.optionId;

    if (optionId === null) {
      return value.text;
    }

    const option = classification.options.find(
      (candidate) => candidate.id === optionId,
    );

    if (option === undefined) {
      throw new UnknownClassificationOptionError(classification.id, optionId);
    }

    return option.name;
  }
}
