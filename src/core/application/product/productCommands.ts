import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import ProductVariant from "../../domain/product/productVariant.js";
import { ConcurrentProductModificationError } from "../shared/applicationErrors.js";
import CatalogRequirements from "../shared/catalogRequirements.js";
import type { AddVariantInput, CreateProductInput } from "./dto/productDtos.js";

/** Comandos del producto: crean y modifican el agregado. */
export default class ProductCommands {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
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
    const category = CatalogRequirements.category(
      this._categories,
      product.categoryId,
    );

    CatalogRequirements.classifiedValues(
      product.values,
      category,
      this._classifications,
    );

    for (const variant of product.variants) {
      CatalogRequirements.classifiedValues(
        variant.values,
        category,
        this._classifications,
      );
    }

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
    const product = CatalogRequirements.product(this._products, productId);
    const category = CatalogRequirements.category(
      this._categories,
      product.categoryId,
    );
    const variant = new ProductVariant(id, sku, values);

    CatalogRequirements.classifiedValues(
      variant.values,
      category,
      this._classifications,
    );

    const next = new Product(
      product.id,
      product.name,
      product.categoryId,
      product.values,
      [...product.variants, variant],
    );

    if (!this._products.saveIfUnchanged(product, next)) {
      throw new ConcurrentProductModificationError(product.id);
    }

    return next;
  }
}
