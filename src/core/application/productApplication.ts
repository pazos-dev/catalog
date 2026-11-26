import Product from "../domain/product/product.js";
import ProductGuard from "../domain/product/productGuard.js";
import type ProductRepository from "../domain/product/productRepository.js";
import type ProductClassificationValue from "../domain/product/productValue.js";
import type Category from "../domain/category/category.js";
import type Classification from "../domain/classification/classification.js";
import type CategoryApplication from "./categoryApplication.js";
import type ClassificationApplication from "./classificationApplication.js";
import { attributeKey } from "../domain/shared/attributeKey.js";
import {
  ClassificationNotFoundError,
  ProductNotFoundError,
  UnknownClassificationOptionError,
} from "./applicationErrors.js";

/** Datos de entrada para crear un producto. */
export type CreateProductInput = {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  readonly values?: readonly ProductClassificationValue[];
};

/** Atributo del producto: la clasificación resuelta y el valor elegido. */
export type ProductAttribute = {
  readonly classificationId: string;
  readonly classificationName: string;
  /** Nombre de la opción elegida o texto libre; null si no se informó. */
  readonly value: string | null;
};

/** Vista del producto con sus clasificaciones resueltas. */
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
};

/** Operaciones del producto. */
export default class ProductApplication {
  constructor(
    private readonly _categories: CategoryApplication,
    private readonly _classifications: ClassificationApplication,
    private readonly _products: ProductRepository,
  ) {}

  create({ id, name, categoryId, values }: CreateProductInput): Product {
    const product = new Product(id, name, categoryId, values);
    const category = this._categories.require(product.categoryId);

    ProductGuard.validValues(product.values, category);
    this.validOptions(product.values);

    this._products.save(product);

    return product;
  }

  find(id: string): Product | null {
    return this._products.findById(id);
  }

  /** Devuelve el producto con sus clasificaciones ya resueltas en atributos. */
  describe(id: string): ProductDescription {
    const { product, attributes } = this.project(id);

    return {
      id: product.id,
      name: product.name,
      categoryId: product.categoryId,
      attributes,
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

  /** Devuelve el producto o falla si no existe. */
  private require(id: string): Product {
    const product = this._products.findById(id);

    if (product === null) {
      throw new ProductNotFoundError(id);
    }

    return product;
  }

  /** Resuelve categoría y atributos una sola vez para las dos proyecciones. */
  private project(id: string): ProductProjection {
    const product = this.require(id);
    const category = this._categories.require(product.categoryId);
    const attributes: ProductAttribute[] = [];

    for (const classificationId of category.classificationFieldIds) {
      const classification = this._classifications.find(classificationId);

      if (classification === null) {
        throw new ClassificationNotFoundError(classificationId);
      }

      const value = product.values.find(
        (candidate) => candidate.classificationId === classificationId,
      );

      attributes.push({
        classificationId: classification.id,
        classificationName: classification.name,
        value: this.attributeValue(classification, value),
      });
    }

    return { product, category, attributes };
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
