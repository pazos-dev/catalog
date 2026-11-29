import { CategoryQueryWindowError } from "./categoryErrors.js";
import CategoryQueryRules from "./categoryQueryRules.js";

/** Ventana de una lista ya resuelta: cuántos elementos se salta y cuántos pide. */
export type CategoryWindow = {
  readonly offset: number;
  readonly limit: number;
};

/** Precondiciones de los listados de categorías. */
export default class CategoryQueryGuard {
  /** Exige una ventana válida para armar la lista. */
  static validWindow(window: CategoryWindow): void {
    if (
      !CategoryQueryRules.validOffset(window.offset) ||
      !CategoryQueryRules.validLimit(window.limit)
    ) {
      throw new CategoryQueryWindowError(window.offset, window.limit);
    }
  }
}
