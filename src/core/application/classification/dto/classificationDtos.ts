import type ClassificationOption from "../../../domain/classification/classificationOption.js";

/** Datos de entrada para crear una clasificación. */
export type CreateClassificationInput = {
  readonly id: string;
  readonly name: string;
  readonly options?: readonly ClassificationOption[];
};

/** Datos de entrada para actualizar una clasificación existente. */
export type UpdateClassificationInput = {
  /** Nombre nuevo; si se omite, conserva el actual. */
  readonly name?: string;
  /** Opciones declaradas; si se omiten, conservan las actuales. */
  readonly options?: readonly ClassificationOption[];
};
