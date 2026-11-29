import type {
  ProductFilter,
  ProductQuery,
  ProductValueFilter,
} from "../../domain/product/productQuery.js";
import {
  ProductQueryFilterError,
  ProductQueryLimitError,
  ProductQueryOffsetError,
  ProductQuerySortError,
} from "./productErrors.js";
import ProductQueryRules from "./productQueryRules.js";

/** Precondiciones de la consulta: la ventana, el orden y los filtros. */
export default class ProductQueryGuard {
  /** Exige una consulta válida para el puerto. */
  static validQuery(query: ProductQuery): void {
    if (!ProductQueryRules.validOffset(query.page.offset)) {
      throw new ProductQueryOffsetError(query.page.offset);
    }

    if (!ProductQueryRules.validLimit(query.page.limit)) {
      throw new ProductQueryLimitError(
        query.page.limit,
        ProductQueryRules.maxLimit,
      );
    }

    if (
      !ProductQueryRules.validSortField(query.sort.field) ||
      !ProductQueryRules.validSortDirection(query.sort.direction)
    ) {
      throw new ProductQuerySortError(query.sort.field, query.sort.direction);
    }

    if (query.filter !== undefined) {
      ProductQueryGuard.validFilter(query.filter);
    }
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
