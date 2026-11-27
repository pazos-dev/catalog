import Classification from "../../domain/classification/classification.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import CatalogRequirements from "../shared/catalogRequirements.js";
import type { CreateClassificationInput } from "./dto/classificationDtos.js";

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
    return CatalogRequirements.classification(this._classifications, id);
  }
}
