import type {
  ProductSort,
  ProductValueFilter,
} from "../../domain/product/productQuery.js";

/** Reglas puras de la consulta de productos: ventana, orden y filtros. */
export default class ProductQueryRules {
  /** Primera página. */
  static readonly defaultOffset = 0;
  /** Tamaño por defecto de una página. */
  static readonly defaultLimit = 20;
  /** Tamaño máximo de una página. */
  static readonly maxLimit = 100;
  /** Orden por defecto: nombre ascendente. */
  static readonly defaultSort: ProductSort = {
    field: "name",
    direction: "asc",
  };

  /** Verdadero cuando la cantidad de productos salteados es válida. */
  static validOffset(offset: number): boolean {
    return Number.isInteger(offset) && offset >= 0;
  }

  /** Verdadero cuando el tamaño de página está dentro del rango. */
  static validLimit(limit: number): boolean {
    return (
      Number.isInteger(limit) &&
      limit >= 1 &&
      limit <= ProductQueryRules.maxLimit
    );
  }

  /** Verdadero cuando el campo de orden es uno de los permitidos. */
  static validSortField(field: string): boolean {
    return field === "name" || field === "id";
  }

  /** Verdadero cuando el sentido del orden es ascendente o descendente. */
  static validSortDirection(direction: string): boolean {
    return direction === "asc" || direction === "desc";
  }

  /** Verdadero cuando el filtro declara clasificación y algún criterio. */
  static validValueFilter(filter: ProductValueFilter): boolean {
    return (
      filter.classificationId.trim() !== "" &&
      ((filter.optionIds?.length ?? 0) > 0 || (filter.text ?? "").trim() !== "")
    );
  }
}
