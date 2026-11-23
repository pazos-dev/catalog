import type { Classification } from '../../core/domain/index.js';
import { ClassificationRepository } from '../../core/domain/index.js';

/** Guarda las clasificaciones en memoria. */
export class InMemoryClassificationRepository extends ClassificationRepository {
  readonly #items = new Map<string, Classification>();

  override findById(id: string): Classification | null {
    return this.#items.get(id) ?? null;
  }

  override save(classification: Classification): void {
    this.#items.set(classification.id, classification);
  }
}
