import { InvalidProductValueError } from "./productErrors.js";

/** Valor de una clasificación: opción predefinida o texto libre, nunca ambos. */
export default class ProductClassificationValue {
  private constructor(
    readonly classificationId: string,
    readonly optionId: string | null,
    readonly text: string | null,
  ) {}

  static fromOption(
    classificationId: string,
    optionId: string,
  ): ProductClassificationValue {
    ProductClassificationValue.validClassificationId(classificationId);

    if (optionId.trim() === "") {
      throw new InvalidProductValueError("la opción no puede estar vacía");
    }

    return new ProductClassificationValue(classificationId, optionId, null);
  }

  static fromText(
    classificationId: string,
    text: string,
  ): ProductClassificationValue {
    ProductClassificationValue.validClassificationId(classificationId);

    if (text.trim() === "") {
      throw new InvalidProductValueError("el texto no puede estar vacío");
    }

    return new ProductClassificationValue(classificationId, null, text);
  }

  /** Verdadero cuando el valor es texto libre en lugar de una opción. */
  get isFreeText(): boolean {
    return this.text !== null;
  }

  equals(other: ProductClassificationValue): boolean {
    return (
      this.classificationId === other.classificationId &&
      this.optionId === other.optionId &&
      this.text === other.text
    );
  }

  private static validClassificationId(classificationId: string): void {
    if (classificationId.trim() === "") {
      throw new InvalidProductValueError(
        "la clasificación no puede estar vacía",
      );
    }
  }
}
