/** Datos de entrada para crear una categoría. */
export interface CreateCategoryDto {
  id: string;
  name: string;
  classificationFieldIds?: readonly string[];
}
