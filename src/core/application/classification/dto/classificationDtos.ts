import type Classification from "../../../domain/classification/classification.js";
import type ClassificationOption from "../../../domain/classification/classificationOption.js";

/** Opción declarada en el límite: sin id, la aplicación lo genera. */
export type ClassificationOptionInput = {
  readonly id?: string;
  readonly name: string;
};

/** Datos de entrada para crear una clasificación. */
export type CreateClassificationInput = {
  /** Id nuevo; si se omite, lo genera la aplicación. */
  readonly id?: string;
  readonly name: string;
  readonly options?: readonly ClassificationOptionInput[];
  /** Sus opciones crean las variantes del producto; por defecto no. */
  readonly varies?: boolean;
};

/** Datos de entrada para actualizar una clasificación existente. */
export type UpdateClassificationInput = {
  /** Nombre nuevo; si se omite, conserva el actual. */
  readonly name?: string;
  /** Opciones declaradas; si se omiten, conservan las actuales. */
  readonly options?: readonly ClassificationOptionInput[];
  /** Marca de variantes; si se omite, conserva la actual. */
  readonly varies?: boolean;
};

/** Ventana pedida para una lista; cada extremo tiene su valor por defecto. */
export type ClassificationPageInput = {
  readonly offset?: number;
  readonly limit?: number;
};

/** Datos de entrada para listar clasificaciones u opciones. */
export type SearchClassificationsInput = {
  /** Texto del nombre; se compara sin mayúsculas ni acentos. */
  readonly text?: string;
  readonly page?: ClassificationPageInput;
};

/** Datos de entrada para listar las opciones de una clasificación. */
export type SearchClassificationOptionsInput = SearchClassificationsInput;

/** Lista de clasificaciones con el total del mismo filtro. */
export type ClassificationList = {
  readonly items: readonly Classification[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
};

/** Lista de opciones de una clasificación con el total del mismo filtro. */
export type ClassificationOptionList = {
  readonly items: readonly ClassificationOption[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
};
