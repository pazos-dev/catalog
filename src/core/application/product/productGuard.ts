import type Category from "../../domain/category/category.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import { InvalidProductValueError } from "../../domain/product/productErrors.js";
import type Product from "../../domain/product/product.js";
import ProductInvariantGuard from "../../domain/product/productGuard.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import type ProductVariant from "../../domain/product/productVariant.js";
import CategoryRules from "../category/categoryRules.js";
import ClassificationGuard from "../classification/classificationGuard.js";
import type { VariantAxisInput } from "./dto/productDtos.js";
import {
  ConcurrentProductModificationError,
  ProductGridAxisEmptyError,
  ProductGridEmptyError,
  ProductGridNotApplicableError,
  ProductNotFoundError,
  ProductVariantNotFoundError,
  SkuInUseError,
} from "./productErrors.js";
import ProductRules, { type GridAxis } from "./productRules.js";

/** Precondiciones del producto: dependen de lo que los repositorios guardan. */
export default class ProductGuard {
  /** Devuelve el producto guardado o falla si no existe. */
  static existing(products: ProductRepository, id: string): Product {
    const product = products.findById(id);

    if (product === null) {
      throw new ProductNotFoundError(id);
    }

    return product;
  }

  /** Devuelve la variante del producto o falla si no existe. */
  static existingVariant(product: Product, variantId: string): ProductVariant {
    const variant = product.variants.find(
      (candidate) => candidate.id === variantId,
    );

    if (variant === undefined) {
      throw new ProductVariantNotFoundError(product.id, variantId);
    }

    return variant;
  }

  /** Exige que la categoría declare la clasificación del valor. */
  static validDeclaredClassification(
    category: Category,
    classificationId: string,
  ): void {
    if (!CategoryRules.declaresClassification(category, classificationId)) {
      throw new InvalidProductValueError(
        `la categoría no declara la clasificación ${classificationId}`,
      );
    }
  }

  /**
   * Exige valores declarados por la categoría, con una clasificación por valor y
   * con una opción existente.
   */
  static validDeclaredValues(
    values: readonly ProductClassificationValue[],
    category: Category,
    classifications: ClassificationRepository,
  ): void {
    const seen = new Set<string>();

    for (const value of values) {
      ProductGuard.validDeclaredClassification(
        category,
        value.classificationId,
      );
      ProductInvariantGuard.validUnrepeatedClassification(
        value.classificationId,
        seen,
      );
    }

    for (const value of values) {
      if (value.optionId !== null) {
        ClassificationGuard.validDeclaredOption(
          classifications,
          value.classificationId,
          value.optionId,
        );
      }
    }
  }

  /** Exige que la grilla declare al menos un eje. */
  static validGridAxes(productId: string, axes: readonly unknown[]): void {
    if (axes.length === 0) {
      throw new ProductGridEmptyError(productId);
    }
  }

  /**
   * Devuelve la variante base de la grilla: el producto debe tener una única
   * variante y esa variante no puede llevar valores.
   */
  static gridBase(product: Product): ProductVariant {
    const [base, ...rest] = product.variants;

    if (base === undefined || rest.length > 0 || base.values.length > 0) {
      throw new ProductGridNotApplicableError(product.id);
    }

    return base;
  }

  /**
   * Resuelve el eje de la grilla: exige al menos una opción, una clasificación
   * declarada por la categoría y opciones declaradas por esa clasificación.
   */
  static validGridAxis(
    category: Category,
    classifications: ClassificationRepository,
    { classificationId, optionIds }: VariantAxisInput,
  ): GridAxis {
    if (optionIds.length === 0) {
      throw new ProductGridAxisEmptyError(classificationId);
    }

    const classification = ClassificationGuard.existing(
      classifications,
      classificationId,
    );

    ProductGuard.validDeclaredClassification(category, classificationId);

    for (const optionId of optionIds) {
      ClassificationGuard.validDeclaredOption(
        classifications,
        classification.id,
        optionId,
      );
    }

    return {
      classificationId,
      options: ProductRules.declaredOptions(classification, optionIds),
    };
  }

  /** Exige que el sku no lo lleve una variante de otro producto del catálogo. */
  static validUnusedSku(
    products: readonly Product[],
    sku: string,
    productId: string | null,
  ): void {
    const owner = ProductRules.skuOwner(products, sku);

    if (owner !== null && owner !== productId) {
      throw new SkuInUseError(sku, owner);
    }
  }

  /** Exige que la escritura haya aplicado sobre el producto leído. */
  static validUnchanged(saved: boolean, productId: string): void {
    if (!saved) {
      throw new ConcurrentProductModificationError(productId);
    }
  }
}
