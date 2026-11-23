import type Classification from "./classification.js";

/** Puerto de persistencia de clasificaciones. */
export default abstract class ClassificationRepository {
  abstract findById(id: string): Classification | null;

  abstract save(classification: Classification): void;
}
