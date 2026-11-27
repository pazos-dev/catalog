import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import { ProductVariantNotFoundError } from "../shared/applicationErrors.js";
import CatalogRequirements from "../shared/catalogRequirements.js";
import type { FlatProduct, ProductDescription } from "./dto/productDtos.js";
import {
  flatProduct,
  flatVariant,
  productDescription,
  projectProduct,
  type ProductProjection,
} from "./productProjection.js";

/** Consultas del producto: no modifican el estado del agregado. */
export default class ProductQueries {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
    private readonly _products: ProductRepository,
  ) {}

  find(id: string): Product | null {
    return this._products.findById(id);
  }

  /** Devuelve el producto con sus clasificaciones y variantes ya resueltas. */
  describe(id: string): ProductDescription {
    return productDescription(this.project(id));
  }

  /** Aplana el producto a un registro de llaves derivadas del nombre. */
  flatten(id: string): FlatProduct {
    return flatProduct(this.project(id));
  }

  /** Aplana una variante: los datos del producto, su sku y los valores de sus ejes. */
  flattenVariant(id: string, variantId: string): FlatProduct {
    const projection = this.project(id);
    const variant = projection.variants.find(
      (candidate) => candidate.id === variantId,
    );

    if (variant === undefined) {
      throw new ProductVariantNotFoundError(id, variantId);
    }

    return flatVariant(projection, variant);
  }

  /** Resuelve producto, categoría y clasificaciones una sola vez. */
  private project(id: string): ProductProjection {
    const product = CatalogRequirements.product(this._products, id);
    const category = CatalogRequirements.category(
      this._categories,
      product.categoryId,
    );

    return projectProduct(product, category, (classificationId) =>
      CatalogRequirements.classification(
        this._classifications,
        classificationId,
      ),
    );
  }
}
