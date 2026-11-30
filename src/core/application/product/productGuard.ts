import type Category from "../../domain/category/category.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import { InvalidProductValueError } from "../../domain/product/productErrors.js";
import type Product from "../../domain/product/product.js";
import ProductInvariantGuard from "../../domain/product/productGuard.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import type ProductVariant from "../../domain/product/productVariant.js";
import ProductVariantGuard from "../../domain/product/productVariantGuard.js";
import CategoryRules from "../category/categoryRules.js";
import ClassificationGuard from "../classification/classificationGuard.js";
import {
  ConcurrentProductModificationError,
  ProductNotFoundError,
  ProductVariantNotFoundError,
  SkuInUseError,
} from "./productErrors.js";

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

  /**
   * Clasificaciones de la categoría que crean variantes, en el orden en que la
   * categoría las declara. Una clasificación sin opciones no crea variantes: un
   * dato persistido puede llegar marcado sin ellas.
   */
  static varyingClassifications(
    category: Category,
    classifications: ClassificationRepository,
  ): readonly Classification[] {
    const varying: Classification[] = [];

    for (const classificationId of category.classificationFieldIds) {
      const classification = ClassificationGuard.existing(
        classifications,
        classificationId,
      );

      if (classification.varies && classification.options.length > 0) {
        varying.push(classification);
      }
    }

    return varying;
  }

  /** Exige que el sku semilla no venga en blanco: de él se derivan los de sus variantes. */
  static validSeedSku(sku: string): void {
    ProductVariantGuard.validSku(sku);
  }

  /**
   * Exige que ninguno de esos skus lo lleve una variante de otro producto.
   * Una sola lectura para todo el lote.
   */
  static validUnusedSkus(
    products: ProductRepository,
    skus: readonly string[],
    productId: string | null,
  ): void {
    const taken = new Map<string, string>();

    for (const product of products.findOwnersOfSkus(skus)) {
      if (product.id === productId) {
        continue;
      }

      for (const variant of product.variants) {
        taken.set(variant.sku, product.id);
      }
    }

    for (const sku of skus) {
      const owner = taken.get(sku);

      if (owner !== undefined) {
        throw new SkuInUseError(sku, owner);
      }
    }
  }

  /** Exige que la escritura haya aplicado sobre el producto leído. */
  static validUnchanged(saved: boolean, productId: string): void {
    if (!saved) {
      throw new ConcurrentProductModificationError(productId);
    }
  }
}
