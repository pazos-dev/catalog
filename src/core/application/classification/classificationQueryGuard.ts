import { ClassificationQueryWindowError } from "./classificationErrors.js";
import ClassificationQueryRules from "./classificationQueryRules.js";

/** Ventana de una lista ya resuelta: cuántos elementos se salta y cuántos pide. */
export type ClassificationWindow = {
  readonly offset: number;
  readonly limit: number;
};

/** Precondiciones de los listados de clasificaciones. */
export default class ClassificationQueryGuard {
  /** Exige una ventana válida para armar la lista. */
  static validWindow(window: ClassificationWindow): void {
    if (
      !ClassificationQueryRules.validOffset(window.offset) ||
      !ClassificationQueryRules.validLimit(window.limit)
    ) {
      throw new ClassificationQueryWindowError(window.offset, window.limit);
    }
  }
}
