import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type Product from "../../domain/product/product.js";
import { InvalidProductValueError } from "../../domain/product/productErrors.js";
import ProductGuard from "../../domain/product/productGuard.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import {
  CategoryNotFoundError,
  ClassificationNotFoundError,
  ProductNotFoundError,
  UnknownClassificationOptionError,
} from "./applicationErrors.js";

/**
 * Precondiciones de la aplicación: dependen de lo que los repositorios guardan y
 * por eso no viven en el dominio.
 */
export default class CatalogRequirements {
  /** Devuelve la categoría o falla si no existe. */
  static category(categories: CategoryRepository, id: string): Category {
    const category = categories.findById(id);

    if (category === null) {
      throw new CategoryNotFoundError(id);
    }

    return category;
  }

  /** Devuelve la clasificación o falla si no existe. */
  static classification(
    classifications: ClassificationRepository,
    id: string,
  ): Classification {
    const classification = classifications.findById(id);

    if (classification === null) {
      throw new ClassificationNotFoundError(id);
    }

    return classification;
  }

  /** Devuelve el producto o falla si no existe. */
  static product(products: ProductRepository, id: string): Product {
    const product = products.findById(id);

    if (product === null) {
      throw new ProductNotFoundError(id);
    }

    return product;
  }

  /** Exige que la categoría declare la clasificación del valor. */
  static declaresClassification(
    category: Category,
    classificationId: string,
  ): void {
    if (!category.declaresClassification(classificationId)) {
      throw new InvalidProductValueError(
        `la categoría no declara la clasificación ${classificationId}`,
      );
    }
  }

  /** Exige que la clasificación declare la opción pedida. */
  static declaresOption(
    classifications: ClassificationRepository,
    classificationId: string,
    optionId: string,
  ): void {
    const classification = classifications.findById(classificationId);

    if (classification === null || !classification.declaresOption(optionId)) {
      throw new UnknownClassificationOptionError(classificationId, optionId);
    }
  }

  /**
   * Exige valores declarados por la categoría, con una clasificación por valor y
   * con una opción existente.
   */
  static classifiedValues(
    values: readonly ProductClassificationValue[],
    category: Category,
    classifications: ClassificationRepository,
  ): void {
    const seen = new Set<string>();

    for (const value of values) {
      CatalogRequirements.declaresClassification(
        category,
        value.classificationId,
      );
      ProductGuard.validUnrepeatedClassification(value.classificationId, seen);
    }

    for (const value of values) {
      if (value.optionId !== null) {
        CatalogRequirements.declaresOption(
          classifications,
          value.classificationId,
          value.optionId,
        );
      }
    }
  }
}
