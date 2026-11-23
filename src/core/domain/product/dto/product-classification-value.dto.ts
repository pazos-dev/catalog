/** Valor de una clasificación: una opción predefinida o un texto libre. */
export interface ProductClassificationValueDto {
  classificationId: string;
  optionId?: string;
  text?: string;
}
