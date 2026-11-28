import type Category from "../../../domain/category/category.js";

/** Datos de entrada para crear una categoría. */
export type CreateCategoryInput = {
  /** Id nuevo; si se omite, lo genera la aplicación. */
  readonly id?: string;
  readonly name: string;
  readonly classificationFieldIds?: readonly string[];
};

/** Datos de entrada para actualizar una categoría existente. */
export type UpdateCategoryInput = {
  /** Nombre nuevo; si se omite, conserva el actual. */
  readonly name?: string;
  /** Clasificaciones declaradas; si se omiten, conservan las actuales. */
  readonly classificationFieldIds?: readonly string[];
};

/** Ventana pedida para una lista; cada extremo tiene su valor por defecto. */
export type CategoryPageInput = {
  readonly offset?: number;
  readonly limit?: number;
};

/** Datos de entrada para listar categorías. */
export type SearchCategoriesInput = {
  /** Texto del nombre; se compara sin mayúsculas ni acentos. */
  readonly text?: string;
  readonly page?: CategoryPageInput;
};

/** Lista de categorías con el total del mismo filtro. */
export type CategoryList = {
  readonly items: readonly Category[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
};
