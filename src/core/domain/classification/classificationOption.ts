import { InvalidClassificationError } from "./classificationErrors.js";

/** Opción predefinida de una clasificación. */
export default class ClassificationOption {
  constructor(
    readonly id: string,
    readonly name: string,
  ) {
    if (id.trim() === "") {
      throw new InvalidClassificationError(
        "el id de la opción no puede estar vacío",
      );
    }
    if (name.trim() === "") {
      throw new InvalidClassificationError(
        "el nombre de la opción no puede estar vacío",
      );
    }
  }

  equals(other: ClassificationOption): boolean {
    return this.id === other.id;
  }
}
