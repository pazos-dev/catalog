import {
  Classification,
  type ClassificationRepository,
  type CreateClassificationDto,
} from '../../domain/index.js';

/** Casos de uso de la clasificación. */
export class ClassificationApplication {
  static create(
    dto: CreateClassificationDto,
    classifications: ClassificationRepository,
  ): Classification {
    const classification = new Classification(dto);
    classifications.save(classification);

    return classification;
  }

  static find(id: string, classifications: ClassificationRepository): Classification | null {
    return classifications.findById(id);
  }
}
