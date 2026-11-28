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
};

/** Datos de entrada para actualizar una clasificación existente. */
export type UpdateClassificationInput = {
  /** Nombre nuevo; si se omite, conserva el actual. */
  readonly name?: string;
  /** Opciones declaradas; si se omiten, conservan las actuales. */
  readonly options?: readonly ClassificationOptionInput[];
};
