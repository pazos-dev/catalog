import type { ProductClassificationValueDto } from '../dto/index.js';
import { InvalidProductError } from '../errors/index.js';
import { ProductRules } from '../rules/index.js';

/** Valor de una clasificación: opción predefinida o texto libre, nunca ambos. */
export class ProductClassificationValue {
  readonly #classificationId: string;
  readonly #optionId: string | null;
  readonly #text: string | null;

  private constructor(classificationId: string, optionId: string | null, text: string | null) {
    this.#classificationId = classificationId;
    this.#optionId = optionId;
    this.#text = text;
  }

  static fromOption(classificationId: string, optionId: string): ProductClassificationValue {
    ProductRules.assertValidValueInput(classificationId, optionId, 'optionId');

    return new ProductClassificationValue(classificationId, optionId, null);
  }

  static fromText(classificationId: string, text: string): ProductClassificationValue {
    ProductRules.assertValidValueInput(classificationId, text, 'text');

    return new ProductClassificationValue(classificationId, null, text);
  }

  /** Construye el valor desde su dto ya validado. */
  static fromDto(dto: ProductClassificationValueDto): ProductClassificationValue {
    if (dto.optionId !== undefined) {
      return ProductClassificationValue.fromOption(dto.classificationId, dto.optionId);
    }
    if (dto.text !== undefined) {
      return ProductClassificationValue.fromText(dto.classificationId, dto.text);
    }

    throw InvalidProductError.emptyValue();
  }

  get classificationId(): string {
    return this.#classificationId;
  }

  get optionId(): string | null {
    return this.#optionId;
  }

  get text(): string | null {
    return this.#text;
  }

  /** Verdadero cuando el valor es texto libre en lugar de una opción. */
  get isFreeText(): boolean {
    return this.#text !== null;
  }

  /** Compara clasificación y contenido activo. */
  equals(other: ProductClassificationValue): boolean {
    return (
      this.#classificationId === other.#classificationId &&
      this.#optionId === other.#optionId &&
      this.#text === other.#text
    );
  }
}
