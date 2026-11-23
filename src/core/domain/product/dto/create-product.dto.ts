import type { ProductClassificationValueDto } from './product-classification-value.dto.js';

/** Datos de entrada para crear un producto. */
export interface CreateProductDto {
  id: string;
  name: string;
  categoryId: string;
  values?: readonly ProductClassificationValueDto[];
}
