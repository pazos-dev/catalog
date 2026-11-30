import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import ProductVariant from "../../domain/product/productVariant.js";
import CategoryGuard from "../category/categoryGuard.js";
import { newId } from "../shared/newId.js";
import type {
  CreateProductInput,
  UpdateProductInput,
  UpdateVariantInput,
} from "./dto/productDtos.js";
import ProductGuard from "./productGuard.js";
import ProductRules from "./productRules.js";
import { SkuPolicyExhaustedError } from "./productErrors.js";
import {
  defaultSkuPolicy,
  MAX_SKU_ATTEMPTS,
  type SkuPolicy,
} from "./skuPolicy.js";

/** Skus de un lote de variantes, para resolverlos en una sola lectura. */
const variantSkus = (variants: readonly ProductVariant[]): readonly string[] =>
  variants.map((variant) => variant.sku);

/** Comandos del producto: crean y modifican el agregado. */
export default class ProductCommands {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
    private readonly _products: ProductRepository,
    private readonly _skuPolicy: SkuPolicy = defaultSkuPolicy,
  ) {}

  /**
   * Crea el producto con las variantes que le crea su categoría: el cartesiano de
   * las clasificaciones que varían, o una sola variante con el sku semilla. Todo
   * el agregado se guarda en una sola escritura.
   */
  create({
    id,
    name,
    categoryId,
    sku,
    values = [],
  }: CreateProductInput): Product {
    // El id se genera una sola vez: todas las variantes lo usan.
    const productId = id ?? newId();
    const category = CategoryGuard.existing(this._categories, categoryId);

    ProductGuard.validDeclaredValues(values, category, this._classifications);

    const variants = this.resolveVariants({
      explicit: sku,
      name,
      productId,
      categoryId,
      varying: ProductGuard.varyingClassifications(
        category,
        this._classifications,
      ),
    });

    const product = new Product(productId, name, categoryId, values, variants);

    this._products.save(product);

    return product;
  }

  /**
   * Variantes del alta: el sku semilla explícito o el primero libre que compone la
   * política. Cada variante deriva su sku del semilla y todo el lote se resuelve
   * en una sola lectura.
   */
  private resolveVariants(input: {
    readonly explicit: string | undefined;
    readonly name: string;
    readonly productId: string;
    readonly categoryId: string;
    readonly varying: readonly Classification[];
  }): readonly ProductVariant[] {
    const variantsOf = (seedSku: string) =>
      ProductRules.materializedVariants(
        input.productId,
        seedSku,
        input.varying,
      );

    if (input.explicit !== undefined) {
      ProductGuard.validSeedSku(input.explicit);

      const variants = variantsOf(input.explicit);

      ProductGuard.validUnusedSkus(this._products, variantSkus(variants), null);

      return variants;
    }

    for (let attempt = 0; attempt < MAX_SKU_ATTEMPTS; attempt += 1) {
      const seedSku = this._skuPolicy({
        productName: input.name,
        productId: input.productId,
        categoryId: input.categoryId,
        attempt,
      });

      ProductGuard.validSeedSku(seedSku);

      const variants = variantsOf(seedSku);

      if (this._products.findOwnersOfSkus(variantSkus(variants)).length === 0) {
        return variants;
      }
    }

    throw new SkuPolicyExhaustedError(input.name, MAX_SKU_ATTEMPTS);
  }

  /**
   * Vuelve a materializar las variantes desde la categoría actual del producto y
   * agrega las combinaciones que ninguna variante cubre todavía. Nunca borra una
   * variante existente: si no falta ninguna, devuelve el producto sin tocarlo.
   */
  refreshVariants(productId: string): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );
    const varying = ProductGuard.varyingClassifications(
      category,
      this._classifications,
    );

    // Sin clasificaciones que varíen no hay combinaciones que agregar.
    if (varying.length === 0) {
      return product;
    }

    const seedSku = ProductRules.seedSku(product);
    const added = ProductRules.variantCombinations(varying)
      .filter(
        (combination) =>
          !product.variants.some((variant) =>
            ProductRules.coversCombination(variant, combination),
          ),
      )
      .map((combination) =>
        ProductRules.variantOf(product.id, seedSku, combination),
      );

    if (added.length === 0) {
      return product;
    }

    // Todo el lote de skus nuevos se resuelve en una sola lectura.
    ProductGuard.validUnusedSkus(
      this._products,
      variantSkus(added),
      product.id,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      [...product.variants, ...added],
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /** Actualiza nombre y valores del producto; un campo omitido conserva el actual. */
  update(productId: string, { name, values }: UpdateProductInput): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );
    const nextValues = values ?? product.values;

    ProductGuard.validDeclaredValues(
      nextValues,
      category,
      this._classifications,
    );

    const next = new Product(
      product.id,
      name ?? product.name,
      product.categoryId,
      nextValues,
      product.variants,
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /** Actualiza el sku o los ejes de la variante; un campo omitido conserva el actual. */
  updateVariant(
    productId: string,
    variantId: string,
    { sku, values }: UpdateVariantInput,
  ): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );
    const current = ProductGuard.existingVariant(product, variantId);
    const variant = new ProductVariant(
      current.id,
      sku ?? current.sku,
      values ?? current.values,
    );

    ProductGuard.validDeclaredValues(
      variant.values,
      category,
      this._classifications,
    );
    ProductGuard.validUnusedSkus(this._products, [variant.sku], product.id);

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      product.variants.map((candidate) =>
        candidate === current ? variant : candidate,
      ),
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /** Elimina una variante; quitar la última falla por la invariante del dominio. */
  removeVariant(productId: string, variantId: string): Product {
    const product = ProductGuard.existing(this._products, productId);
    const variant = ProductGuard.existingVariant(product, variantId);
    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      product.variants.filter((candidate) => candidate !== variant),
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /** Elimina el producto y falla si otra escritura lo reemplazó antes. */
  remove(productId: string): void {
    const product = ProductGuard.existing(this._products, productId);

    ProductGuard.validUnchanged(
      this._products.removeIfUnchanged(product),
      product.id,
    );
  }
}
