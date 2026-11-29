import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import { InvalidProductValueError } from "../../domain/product/productErrors.js";
import type Product from "../../domain/product/product.js";
import ProductInvariantGuard from "../../domain/product/productGuard.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import type ProductVariant from "../../domain/product/productVariant.js";
import CategoryGuard from "../category/categoryGuard.js";
import CategoryRules from "../category/categoryRules.js";
import ClassificationGuard from "../classification/classificationGuard.js";
import type { VariantAxisInput } from "./dto/productDtos.js";
import {
  ConcurrentProductModificationError,
  ProductGridAxisEmptyError,
  ProductGridAxisNotUsedError,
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
    axis: VariantAxisInput,
  ): GridAxis {
    const classification = ProductGuard.gridClassification(
      category,
      classifications,
      axis,
    );

    return {
      classificationId: classification.id,
      options: ProductRules.declaredOptions(classification, axis.optionIds),
    };
  }

  /**
   * Resuelve la clasificación de un eje: la categoría tiene que declararla y las
   * opciones pedidas tienen que existir. La clasificación se lee una sola vez.
   */
  static gridClassification(
    category: Category,
    classifications: ClassificationRepository,
    { classificationId, optionIds }: VariantAxisInput,
  ): Classification {
    if (optionIds.length === 0) {
      throw new ProductGridAxisEmptyError(classificationId);
    }

    const classification = ClassificationGuard.existing(
      classifications,
      classificationId,
    );

    ProductGuard.validDeclaredClassification(category, classificationId);

    // La clasificación ya está leída: las opciones se validan en memoria.
    for (const optionId of optionIds) {
      ClassificationGuard.validOption(classification, optionId);
    }

    return classification;
  }

  /**
   * Ejes que el producto ya usa, en el orden de sus variantes, con las opciones
   * usadas más las que se agreguen al eje extendido. La clasificación de ese eje
   * llega resuelta para no leerla dos veces; las demás se leen una sola vez.
   */
  static usedGridAxes(
    product: Product,
    classifications: ClassificationRepository,
    expanded: {
      readonly classificationId: string;
      readonly classification: Classification;
      readonly optionIds: readonly string[];
    },
  ): readonly GridAxis[] {
    const [reference] = product.variants;
    const axes = (reference?.values ?? []).map((value) => {
      const isExpanded = value.classificationId === expanded.classificationId;
      const classification = isExpanded
        ? expanded.classification
        : ClassificationGuard.existing(classifications, value.classificationId);
      const optionIds = [
        ...ProductRules.usedOptionIds(product, value.classificationId),
        ...(isExpanded ? expanded.optionIds : []),
      ];

      return {
        classificationId: classification.id,
        options: ProductRules.declaredOptions(classification, optionIds),
      };
    });

    ProductGuard.validGridAxes(product.id, axes);

    return axes;
  }

  /** Exige que el producto use el eje: la grilla suma opciones, nunca ejes. */
  static validUsedAxis(product: Product, classificationId: string): void {
    if (!ProductRules.isAxis(product, classificationId)) {
      throw new ProductGridAxisNotUsedError(product.id, classificationId);
    }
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

  /**
   * Precondiciones del alta en una sola llamada: la categoría existe y los
   * valores que describe el producto están declarados por ella.
   */
  static validNewProduct(
    categories: CategoryRepository,
    classifications: ClassificationRepository,
    draft: {
      readonly categoryId: string;
      readonly values: readonly ProductClassificationValue[];
    },
  ): void {
    const category = CategoryGuard.existing(categories, draft.categoryId);

    ProductGuard.validDeclaredValues(draft.values, category, classifications);
  }

  /** Exige que la escritura haya aplicado sobre el producto leído. */
  static validUnchanged(saved: boolean, productId: string): void {
    if (!saved) {
      throw new ConcurrentProductModificationError(productId);
    }
  }
}
