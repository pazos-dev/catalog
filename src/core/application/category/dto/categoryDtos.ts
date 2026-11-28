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
