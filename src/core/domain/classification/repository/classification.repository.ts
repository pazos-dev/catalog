import type { Classification } from '../classification.js';

/** Puerto de acceso a clasificaciones. */
export abstract class ClassificationRepository {
  abstract findById(id: string): Classification | null;

  abstract save(classification: Classification): void;
}
