import { Classification, type CreateClassificationDto } from '../../domain/index.js';

/** Crea una clasificación a partir de sus datos de entrada. */
export class CreateClassificationUseCase {
  execute(dto: CreateClassificationDto): Classification {
    return new Classification(dto);
  }
}
