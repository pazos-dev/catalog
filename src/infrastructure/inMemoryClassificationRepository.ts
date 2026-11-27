import type Classification from "../core/domain/classification/classification.js";
import ClassificationRepository from "../core/domain/classification/classificationRepository.js";

/** Guarda las clasificaciones en memoria. */
export default class InMemoryClassificationRepository extends ClassificationRepository {
  private readonly _items = new Map<string, Classification>();

  override findById(id: string): Classification | null {
    return this._items.get(id) ?? null;
  }

  override findAll(): readonly Classification[] {
    return [...this._items.values()];
  }

  override save(classification: Classification): void {
    this._items.set(classification.id, classification);
  }

  override saveIfUnchanged(
    previous: Classification,
    next: Classification,
  ): boolean {
    if (this._items.get(previous.id) !== previous) {
      return false;
    }

    this.save(next);

    return true;
  }

  override removeIfUnchanged(previous: Classification): boolean {
    if (this._items.get(previous.id) !== previous) {
      return false;
    }

    this._items.delete(previous.id);

    return true;
  }
}
