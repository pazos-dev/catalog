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
} from "./dto/productDtos.js";
import { SkuPolicyExhaustedError } from "./productErrors.js";
import ProductGuard from "./productGuard.js";
import ProductRules from "./productRules.js";
import { defaultSkuPolicy, type SkuPolicy } from "./skuPolicy.js";

/** Intentos que la política puede gastar antes de darse por agotada. */
const MAX_SKU_ATTEMPTS = 100;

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
    const baseSku = sku ?? this.composedSku(name, productId, categoryId);

    // El producto todavía no existe: ningún producto es dueño del sku.
    ProductGuard.validUnusedSku(this._products.findAll(), baseSku, null);

    const product = new Product(productId, name, categoryId, values, [
      new ProductVariant(productId, baseSku),
    ]);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );

    ProductGuard.validDeclaredValues(
      product.values,
      category,
      this._classifications,
    );

    for (const variant of product.variants) {
      ProductGuard.validDeclaredValues(
        variant.values,
        category,
        this._classifications,
      );
    }

    this._products.save(product);

    return product;
  }

  /** Sku libre que compone la política: sube el intento mientras el catálogo lo tenga. */
  private composedSku(
    productName: string,
    productId: string,
    categoryId: string,
  ): string {
    const products = this._products.findAll();

    for (let attempt = 0; attempt < MAX_SKU_ATTEMPTS; attempt += 1) {
      const sku = this._skuPolicy({
        productName,
        productId,
        categoryId,
        attempt,
      });

      if (ProductRules.skuOwner(products, sku) === null) {
        return sku;
      }
    }

    throw new SkuPolicyExhaustedError(productName, MAX_SKU_ATTEMPTS);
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
    ProductGuard.validUnusedSku(
      this._products.findAll(),
      variant.sku,
      product.id,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      [...product.variants, variant],
    );

    ProductGuard.validUnchanged(
      this._products.saveIfUnchanged(product, next),
      product.id,
    );

    return next;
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

    const products = this._products.findAll();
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

    // Cada sku compuesto se compara con el catálogo leído una sola vez.
    for (const variant of variants) {
      ProductGuard.validUnusedSku(products, variant.sku, product.id);
    }

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      variants,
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
    ProductGuard.validUnusedSku(
      this._products.findAll(),
      variant.sku,
      product.id,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      product.variants.map((candidate) =>
        candidate === current ? variant : candidate,
      ),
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
