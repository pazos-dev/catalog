import type ClassificationOption from "../../../domain/classification/classificationOption.js";

/** Datos de entrada para crear una clasificación. */
export type CreateClassificationInput = {
  readonly id: string;
  readonly name: string;
  readonly options?: readonly ClassificationOption[];
};
