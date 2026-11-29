import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import ProductClassificationValue from "../../domain/product/productValue.js";
import ProductVariant from "../../domain/product/productVariant.js";
import CategoryGuard from "../category/categoryGuard.js";
import { newId } from "../shared/newId.js";
import type {
  AddVariantInput,
  CreateProductInput,
  GenerateVariantsInput,
  UpdateProductInput,
  UpdateVariantInput,
  VariantAxisInput,
} from "./dto/productDtos.js";
import ProductGuard from "./productGuard.js";
import ProductRules from "./productRules.js";
import { SkuPolicyExhaustedError } from "./productErrors.js";
import {
  defaultSkuPolicy,
  MAX_SKU_ATTEMPTS,
  type SkuPolicy,
} from "./skuPolicy.js";

/** Comandos del producto: crean y modifican el agregado. */
export default class ProductCommands {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
    private readonly _products: ProductRepository,
    private readonly _skuPolicy: SkuPolicy = defaultSkuPolicy,
  ) {}

  /** Crea el producto junto con su variante base, que lleva el id del producto. */
  create({
    id,
    name,
    categoryId,
    sku,
    values = [],
  }: CreateProductInput): Product {
    // El id se genera una sola vez: la variante base lo reutiliza.
    const productId = id ?? newId();
    // Un sku explícito manda: la política solo compone cuando falta.
    const baseSku = this.resolveSku({
      explicit: sku,
      name,
      productId,
      categoryId,
    });

    ProductGuard.validNewProduct(this._categories, this._classifications, {
      categoryId,
      values,
    });

    const product = new Product(productId, name, categoryId, values, [
      new ProductVariant(productId, baseSku),
    ]);

    this._products.save(product);

    return product;
  }

  /**
   * Agrega una variante al producto y guarda el agregado resultante: las
   * validaciones del producto vuelven a correr, así que una variante inválida no
   * se guarda. Falla si otra escritura reemplazó el producto leído.
   */
  addVariant(
    productId: string,
    { id, sku, values = [] }: AddVariantInput,
  ): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );
    const variant = new ProductVariant(id ?? newId(), sku, values);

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
      [...product.variants, variant],
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /**
   * Sku del producto nuevo: el explícito, o el primero libre que compone la
   * política. Una lectura por candidato, y el primero suele estar libre.
   */
  private resolveSku(input: {
    readonly explicit: string | undefined;
    readonly name: string;
    readonly productId: string;
    readonly categoryId: string;
  }): string {
    if (input.explicit !== undefined) {
      ProductGuard.validUnusedSkus(this._products, [input.explicit], null);

      return input.explicit;
    }

    for (let attempt = 0; attempt < MAX_SKU_ATTEMPTS; attempt += 1) {
      const sku = this._skuPolicy({
        productName: input.name,
        productId: input.productId,
        categoryId: input.categoryId,
        attempt,
      });

      if (this._products.findOwnersOfSkus([sku]).length === 0) {
        return sku;
      }
    }

    throw new SkuPolicyExhaustedError(input.name, MAX_SKU_ATTEMPTS);
  }

  /**
   * Reemplaza la variante base por la grilla completa de ejes: compone el id y el
   * sku de cada variante y conserva los valores del producto. Falla si otra
   * escritura reemplazó el producto leído.
   */
  generateVariants(
    productId: string,
    { axes }: GenerateVariantsInput,
  ): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );
    const base = ProductGuard.gridBase(product);
    const grids = axes.map((axis) =>
      ProductGuard.validGridAxis(category, this._classifications, axis),
    );

    ProductGuard.validGridAxes(product.id, grids);

    const variants = ProductRules.gridCombinations(grids).map((combination) => {
      const options = combination.map((gridOption) => gridOption.option);

      return new ProductVariant(
        ProductRules.variantId(product.id, options),
        ProductRules.variantSku(base.sku, options),
        combination.map((gridOption) =>
          ProductClassificationValue.fromOption(
            gridOption.classificationId,
            gridOption.option.id,
          ),
        ),
      );
    });

    // Todo el lote de skus compuestos se resuelve en una sola lectura.
    ProductGuard.validUnusedSkus(
      this._products,
      variants.map((variant) => variant.sku),
      product.id,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      variants,
      product.createdAt,
      new Date().toISOString(),
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
  }

  /**
   * Extiende la grilla de un eje que el producto ya usa: suma las opciones que
   * falten y crea una variante por cada combinación nueva, con el id y el sku
   * derivados igual que en `generateVariants`. Repetir la llamada no agrega nada.
   */
  expandGrid(
    productId: string,
    { classificationId, optionIds }: VariantAxisInput,
  ): Product {
    const product = ProductGuard.existing(this._products, productId);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );

    ProductGuard.validUsedAxis(product, classificationId);

    const classification = ProductGuard.gridClassification(
      category,
      this._classifications,
      { classificationId, optionIds },
    );
    const used = new Set(ProductRules.usedOptionIds(product, classificationId));
    const added = optionIds.filter((optionId) => !used.has(optionId));

    // Sin opciones nuevas no hay nada que escribir: el producto no se toca.
    if (added.length === 0) {
      return product;
    }

    const axes = ProductGuard.usedGridAxes(product, this._classifications, {
      classificationId,
      classification,
      optionIds: added,
    });
    const baseSku = ProductRules.gridBaseSku(product);
    const existing = new Set(product.variants.map((variant) => variant.id));

    const variants = ProductRules.gridCombinations(axes).flatMap(
      (combination) => {
        const options = combination.map((gridOption) => gridOption.option);
        const id = ProductRules.variantId(product.id, options);

        if (existing.has(id)) {
          return [];
        }

        return [
          new ProductVariant(
            id,
            ProductRules.variantSku(baseSku, options),
            combination.map((gridOption) =>
              ProductClassificationValue.fromOption(
                gridOption.classificationId,
                gridOption.option.id,
              ),
            ),
          ),
        ];
      },
    );

    // Todo el lote de skus nuevos se resuelve en una sola lectura.
    ProductGuard.validUnusedSkus(
      this._products,
      variants.map((variant) => variant.sku),
      product.id,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      [...product.variants, ...variants],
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
