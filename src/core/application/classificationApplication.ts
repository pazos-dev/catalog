import Classification from "../domain/classification/classification.js";
import type ClassificationOption from "../domain/classification/classificationOption.js";
import type ClassificationRepository from "../domain/classification/classificationRepository.js";
import { ClassificationNotFoundError } from "./applicationErrors.js";

/** Datos de entrada para crear una clasificación. */
export type CreateClassificationInput = {
  readonly id: string;
  readonly name: string;
  readonly options?: readonly ClassificationOption[];
};

/** Operaciones de la clasificación. */
export default class ClassificationApplication {
  constructor(private readonly _classifications: ClassificationRepository) {}

  create({ id, name, options }: CreateClassificationInput): Classification {
    const classification = new Classification(id, name, options);
    this._classifications.save(classification);

    return classification;
  }

  find(id: string): Classification | null {
    return this._classifications.findById(id);
  }

  /** Devuelve la clasificación o falla si no existe. */
  require(id: string): Classification {
    const classification = this._classifications.findById(id);

    if (classification === null) {
      throw new ClassificationNotFoundError(id);
    }

    return classification;
  }
}
