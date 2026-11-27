import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import type ProductVariant from "../../domain/product/productVariant.js";
import { attributeKey } from "../../domain/shared/attributeKey.js";
import CategoryGuard from "../category/categoryGuard.js";
import ClassificationGuard from "../classification/classificationGuard.js";
import { UnknownClassificationOptionError } from "../classification/classificationErrors.js";
import type {
  FlatProduct,
  ProductAttribute,
  ProductDescription,
  ProductVariantDescription,
} from "./dto/productDtos.js";
import ProductGuard from "./productGuard.js";
import ProductRules from "./productRules.js";

/** Resuelve una clasificación por id: la aplicación decide de dónde sale. */
type ClassificationResolver = (classificationId: string) => Classification;

/** Lo que la proyección resuelve de un producto antes de darle forma. */
type ProductProjection = {
  readonly product: Product;
  readonly category: Category;
  readonly attributes: readonly ProductAttribute[];
  readonly axes: readonly Classification[];
};

/**
 * Resuelve el valor visible de un atributo: nombre de la opción elegida o el
 * texto libre. Sin valor informado devuelve null.
 */
const attributeValue = (
  classification: Classification,
  value: ProductClassificationValue | undefined,
): string | null => {
  if (value === undefined) {
    return null;
  }

  const optionId = value.optionId;

  if (optionId === null) {
    return value.text;
  }

  const option = classification.options.find(
    (candidate) => candidate.id === optionId,
  );

  if (option === undefined) {
    throw new UnknownClassificationOptionError(classification.id, optionId);
  }

  return option.name;
};

/** Atributo de la clasificación con el valor que el producto o la variante lleva. */
const attribute = (
  classification: Classification,
  value: ProductClassificationValue | undefined,
): ProductAttribute => ({
  classificationId: classification.id,
  classificationName: classification.name,
  value: attributeValue(classification, value),
});

/** Atributo de una variante: el eje resuelto con el valor que esa variante lleva. */
const variantAttribute = (
  classification: Classification,
  variant: ProductVariant,
): ProductAttribute =>
  attribute(
    classification,
    variant.values.find(
      (candidate) => candidate.classificationId === classification.id,
    ),
  );

/** Atributos de los ejes que la variante lleva. */
const variantAttributes = (
  axes: readonly Classification[],
  variant: ProductVariant,
): ProductAttribute[] =>
  axes.map((classification) => variantAttribute(classification, variant));

/** Convierte atributos en llaves derivadas del nombre de su clasificación. */
const attributeValues = (
  attributes: readonly ProductAttribute[],
): Record<string, string | null> => {
  const values: Record<string, string | null> = {};

  for (const item of attributes) {
    values[attributeKey(item.classificationName)] = item.value;
  }

  return values;
};

/** Campos fijos del registro plano del producto. */
const flatFields = (product: Product, category: Category) => ({
  id: product.id,
  name: product.name,
  category: category.name,
});

/** Resuelve atributos y ejes del producto en el orden que la categoría declara. */
const projectProduct = (
  product: Product,
  category: Category,
  resolve: ClassificationResolver,
): ProductProjection => {
  const attributes: ProductAttribute[] = [];
  const axes: Classification[] = [];

  for (const variant of product.variants) {
    for (const value of variant.values) {
      // Exige que la clasificación del eje exista antes de proyectarla.
      resolve(value.classificationId);
    }
  }

  for (const classificationId of category.classificationFieldIds) {
    const classification = resolve(classificationId);
    const value = product.values.find(
      (candidate) => candidate.classificationId === classificationId,
    );

    if (ProductRules.isAxis(product, classificationId)) {
      axes.push(classification);
    }

    attributes.push(attribute(classification, value));
  }

  return { product, category, attributes, axes };
};

/** Vista del producto con sus clasificaciones y variantes resueltas. */
const productDescription = ({
  product,
  attributes,
  axes,
}: ProductProjection): ProductDescription => ({
  id: product.id,
  name: product.name,
  categoryId: product.categoryId,
  attributes,
  variants: product.variants.map((variant): ProductVariantDescription => ({
    id: variant.id,
    sku: variant.sku,
    attributes: variantAttributes(axes, variant),
  })),
});

/** Aplana el producto a un registro de llaves derivadas del nombre. */
const flatProduct = ({
  product,
  category,
  attributes,
}: ProductProjection): FlatProduct => ({
  ...flatFields(product, category),
  ...attributeValues(attributes),
});

/** Aplana una variante: los datos del producto, su sku y los valores de sus ejes. */
const flatVariant = (
  { product, category, attributes, axes }: ProductProjection,
  variant: ProductVariant,
): FlatProduct => ({
  ...flatFields(product, category),
  sku: variant.sku,
  ...attributeValues([...attributes, ...variantAttributes(axes, variant)]),
});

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

    return flatVariant(
      projection,
      ProductGuard.existingVariant(projection.product, variantId),
    );
  }

  /** Resuelve producto, categoría y clasificaciones una sola vez. */
  private project(id: string): ProductProjection {
    const product = ProductGuard.existing(this._products, id);
    const category = CategoryGuard.existing(
      this._categories,
      product.categoryId,
    );

    return projectProduct(product, category, (classificationId) =>
      ClassificationGuard.existing(this._classifications, classificationId),
    );
  }
}
