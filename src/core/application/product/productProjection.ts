import type Category from "../../domain/category/category.js";
import type Classification from "../../domain/classification/classification.js";
import type Product from "../../domain/product/product.js";
import type ProductClassificationValue from "../../domain/product/productValue.js";
import type ProductVariant from "../../domain/product/productVariant.js";
import { attributeKey } from "../../domain/shared/attributeKey.js";
import { UnknownClassificationOptionError } from "../shared/applicationErrors.js";
import type {
  FlatProduct,
  ProductAttribute,
  ProductDescription,
  ProductVariantDescription,
} from "./dto/productDtos.js";

/** Resuelve una clasificación por id: la aplicación decide de dónde sale. */
export type ClassificationResolver = (
  classificationId: string,
) => Classification;

/** Lo que la proyección resuelve de un producto antes de darle forma. */
export type ProductProjection = {
  readonly product: Product;
  readonly category: Category;
  readonly attributes: readonly ProductAttribute[];
  readonly variants: readonly ProductVariantDescription[];
};

/** Verdadero cuando alguna variante informa un valor para esa clasificación. */
const isAxis = (product: Product, classificationId: string): boolean =>
  product.variants.some((variant) =>
    variant.values.some((value) => value.classificationId === classificationId),
  );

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

/** Resuelve atributos y variantes del producto en el orden que la categoría declara. */
export const projectProduct = (
  product: Product,
  category: Category,
  resolve: ClassificationResolver,
): ProductProjection => {
  const attributes: ProductAttribute[] = [];
  const axes: string[] = [];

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

    if (isAxis(product, classificationId)) {
      axes.push(classificationId);
    }

    attributes.push(attribute(classification, value));
  }

  const variants = product.variants.map((variant) => ({
    id: variant.id,
    sku: variant.sku,
    attributes: axes.map((classificationId) =>
      variantAttribute(resolve(classificationId), variant),
    ),
  }));

  return { product, category, attributes, variants };
};

/** Vista del producto con sus clasificaciones y variantes resueltas. */
export const productDescription = ({
  product,
  attributes,
  variants,
}: ProductProjection): ProductDescription => ({
  id: product.id,
  name: product.name,
  categoryId: product.categoryId,
  attributes,
  variants,
});

/** Aplana el producto a un registro de llaves derivadas del nombre. */
export const flatProduct = ({
  product,
  category,
  attributes,
}: ProductProjection): FlatProduct => ({
  id: product.id,
  name: product.name,
  category: category.name,
  ...attributeValues(attributes),
});

/** Aplana una variante: los datos del producto, su sku y los valores de sus ejes. */
export const flatVariant = (
  { product, category, attributes }: ProductProjection,
  variant: ProductVariantDescription,
): FlatProduct => ({
  id: product.id,
  name: product.name,
  category: category.name,
  sku: variant.sku,
  ...attributeValues([...attributes, ...variant.attributes]),
});
