import type Product from "./product.js";

/** Filtro por los valores de una clasificación: opciones declaradas o texto libre. */
export type ProductValueFilter = {
  readonly classificationId: string;
  /** Opciones aceptadas; omitido no restringe por opción. */
  readonly optionIds?: readonly string[];
  /** Texto libre aceptado; se compara sin mayúsculas ni acentos. */
  readonly text?: string;
};

/** Campo por el que se ordena la página. */
export type ProductSortField = "name" | "id" | "createdAt" | "updatedAt";

/** Orden de la página; el nombre se compara sin mayúsculas ni acentos. */
export type ProductSort = {
  readonly field: ProductSortField;
  readonly direction: "asc" | "desc";
};

/** Ventana de la página: cuántos productos se saltan y cuántos se piden. */
export type ProductWindow = {
  readonly offset: number;
  readonly limit: number;
};

/** Filtros de la consulta: todos los declarados deben cumplirse. */
export type ProductFilter = {
  readonly categoryId?: string;
  /** Coincide con el nombre del producto o con el sku de alguna variante. */
  readonly text?: string;
  /** Valores que describen el producto entero. */
  readonly attributes?: readonly ProductValueFilter[];
  /** Valores de los ejes: el producto entra si alguna variante los cumple. */
  readonly axisValues?: readonly ProductValueFilter[];
};

/** Consulta de productos que recibe el puerto. */
export type ProductQuery = {
  readonly filter?: ProductFilter;
  readonly sort: ProductSort;
  readonly page: ProductWindow;
};

/** Productos de una categoría, para un panel de conteos. */
export type ProductCategoryCount = {
  readonly categoryId: string;
  readonly total: number;
};

/** Página de productos: el total sale del mismo filtro que los ítems. */
export type ProductPage = {
  readonly items: readonly Product[];
  readonly total: number;
};
