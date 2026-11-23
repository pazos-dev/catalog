import type { CreateClassificationOptionDto } from './create-classification-option.dto.js';

/** Datos de entrada para crear una clasificación. */
export interface CreateClassificationDto {
  id: string;
  name: string;
  options?: readonly CreateClassificationOptionDto[];
}
