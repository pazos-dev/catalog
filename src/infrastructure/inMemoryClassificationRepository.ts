import type Classification from "../core/domain/classification/classification.js";
import ClassificationRepository from "../core/domain/classification/classificationRepository.js";

/** Guarda las clasificaciones en memoria. */
export default class InMemoryClassificationRepository extends ClassificationRepository {
  private readonly _items = new Map<string, Classification>();

  override findById(id: string): Classification | null {
    return this._items.get(id) ?? null;
  }

  override save(classification: Classification): void {
    this._items.set(classification.id, classification);
  }
}
