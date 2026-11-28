import type {
  ProductFilter,
  ProductQuery,
  ProductValueFilter,
} from "../../domain/product/productQuery.js";
import type { SearchProductsInput } from "./dto/productDtos.js";
import {
  ProductQueryFilterError,
  ProductQueryLimitError,
  ProductQueryOffsetError,
  ProductQuerySortError,
} from "./productErrors.js";
import ProductQueryRules from "./productQueryRules.js";

/** Precondiciones de la consulta: la ventana, el orden y los filtros. */
export default class ProductQueryGuard {
  /** Compone la consulta del puerto, aplicando los valores por defecto. */
  static query(input: SearchProductsInput): ProductQuery {
    const offset = input.page?.offset ?? ProductQueryRules.defaultOffset;
    const limit = input.page?.limit ?? ProductQueryRules.defaultLimit;

    if (!ProductQueryRules.validOffset(offset)) {
      throw new ProductQueryOffsetError(offset);
    }

    if (!ProductQueryRules.validLimit(limit)) {
      throw new ProductQueryLimitError(limit, ProductQueryRules.maxLimit);
    }

    const sort = input.sort ?? ProductQueryRules.defaultSort;

    if (
      !ProductQueryRules.validSortField(sort.field) ||
      !ProductQueryRules.validSortDirection(sort.direction)
    ) {
      throw new ProductQuerySortError(sort.field, sort.direction);
    }

    if (input.filter !== undefined) {
      ProductQueryGuard.validFilter(input.filter);
    }

    return input.filter === undefined
      ? { sort, page: { offset, limit } }
      : { filter: input.filter, sort, page: { offset, limit } };
  }

  /** Exige que todos los filtros declarados tengan clasificación y criterio. */
  static validFilter(filter: ProductFilter): void {
    if (filter.categoryId !== undefined && filter.categoryId.trim() === "") {
      throw new ProductQueryFilterError("la categoría no puede estar vacía");
    }

    ProductQueryGuard.validValueFilters("attributes", filter.attributes ?? []);
    ProductQueryGuard.validValueFilters("axisValues", filter.axisValues ?? []);
  }

  /** Exige clasificación declarada y al menos una opción o un texto. */
  private static validValueFilters(
    name: string,
    filters: readonly ProductValueFilter[],
  ): void {
    for (const filter of filters) {
      if (filter.classificationId.trim() === "") {
        throw new ProductQueryFilterError(
          `${name} declara un filtro sin clasificación`,
        );
      }

      if (!ProductQueryRules.validValueFilter(filter)) {
        throw new ProductQueryFilterError(
          `${name} no declara opciones ni texto para ${filter.classificationId}`,
        );
      }
    }
  }
}
