/** Datos de entrada para crear una categoría. */
export type CreateCategoryInput = {
  readonly id: string;
  readonly name: string;
  readonly classificationFieldIds?: readonly string[];
};
