import type Product from "./product.js";
import type {
  ProductFilter,
  ProductSort,
  ProductValueFilter,
} from "./productQuery.js";
import type ProductClassificationValue from "./productValue.js";
import type ProductVariant from "./productVariant.js";

/** Predicados puros de consulta: deciden qué entra en una página y en qué orden. */
export default class ProductFilterRules {
  /** Verdadero cuando el producto cumple todos los filtros declarados. */
  static matchesFilter(
    product: Product,
    filter: ProductFilter | undefined,
  ): boolean {
    if (filter === undefined) {
      return true;
    }

    if (
      filter.categoryId !== undefined &&
      product.categoryId !== filter.categoryId
    ) {
      return false;
    }

    if (
      filter.text !== undefined &&
      !ProductFilterRules.matchesText(product, filter.text)
    ) {
      return false;
    }

    return (
      ProductFilterRules.matchesValues(
        product.values,
        filter.attributes ?? [],
      ) &&
      ProductFilterRules.matchesAxisValues(product, filter.axisValues ?? [])
    );
  }

  /** Verdadero cuando todas las clasificaciones del filtro encuentran su valor. */
  static matchesValues(
    values: readonly ProductClassificationValue[],
    filters: readonly ProductValueFilter[],
  ): boolean {
    return filters.every((filter) =>
      values.some(
        (value) =>
          value.classificationId === filter.classificationId &&
          ProductFilterRules.matchesValue(value, filter),
      ),
    );
  }

  /** Verdadero cuando alguna variante cumple todos los filtros de ejes. */
  static matchesAxisValues(
    product: Product,
    filters: readonly ProductValueFilter[],
  ): boolean {
    return (
      filters.length === 0 ||
      product.variants.some((variant) =>
        ProductFilterRules.matchesValues(variant.values, filters),
      )
    );
  }

  /** Variantes que cumplen todos los filtros de ejes; todas si no hay filtros. */
  static matchingVariants(
    product: Product,
    filters: readonly ProductValueFilter[],
  ): readonly ProductVariant[] {
    return filters.length === 0
      ? product.variants
      : product.variants.filter((variant) =>
          ProductFilterRules.matchesValues(variant.values, filters),
        );
  }

  /** Verdadero cuando el texto está en el nombre o en el sku de alguna variante. */
  static matchesText(product: Product, text: string): boolean {
    const needle = ProductFilterRules.fold(text);

    if (needle === "") {
      return true;
    }

    return (
      ProductFilterRules.fold(product.name).includes(needle) ||
      product.variants.some((variant) =>
        ProductFilterRules.fold(variant.sku).includes(needle),
      )
    );
  }

  /** Orden pedido con desempate final por id, que mantiene la página estable. */
  static compare(uno: Product, otro: Product, sort: ProductSort): number {
    const left = ProductFilterRules.sortKey(uno, sort);
    const right = ProductFilterRules.sortKey(otro, sort);
    const order = left < right ? -1 : left > right ? 1 : 0;

    if (order !== 0) {
      return sort.direction === "desc" ? -order : order;
    }

    return uno.id < otro.id ? -1 : uno.id > otro.id ? 1 : 0;
  }

  /** Verdadero cuando el valor coincide con una opción pedida o con el texto. */
  private static matchesValue(
    value: ProductClassificationValue,
    filter: ProductValueFilter,
  ): boolean {
    if (
      value.optionId !== null &&
      (filter.optionIds ?? []).includes(value.optionId)
    ) {
      return true;
    }

    if (value.text === null || filter.text === undefined) {
      return false;
    }

    const needle = ProductFilterRules.fold(filter.text);

    return (
      needle !== "" && ProductFilterRules.fold(value.text).includes(needle)
    );
  }

  /** Llave de orden: el nombre plegado o el id tal cual. */
  private static sortKey(product: Product, sort: ProductSort): string {
    return sort.field === "name"
      ? ProductFilterRules.fold(product.name)
      : product.id;
  }

  /** Minúsculas y sin acentos: la forma en que se comparan los textos del catálogo. */
  private static fold(text: string): string {
    return text
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }
}
