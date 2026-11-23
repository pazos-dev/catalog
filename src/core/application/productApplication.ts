import Product from "../domain/product/product.js";
import ProductGuard from "../domain/product/productGuard.js";
import type ProductRepository from "../domain/product/productRepository.js";
import type ProductClassificationValue from "../domain/product/productValue.js";
import type CategoryApplication from "./categoryApplication.js";
import type ClassificationApplication from "./classificationApplication.js";
import { UnknownClassificationOptionError } from "./applicationErrors.js";

/** Operaciones del producto. */
export default class ProductApplication {
  constructor(
    private readonly _categories: CategoryApplication,
    private readonly _classifications: ClassificationApplication,
    private readonly _products: ProductRepository,
  ) {}

  create(
    id: string,
    name: string,
    categoryId: string,
    values: readonly ProductClassificationValue[] = [],
  ): Product {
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
}
