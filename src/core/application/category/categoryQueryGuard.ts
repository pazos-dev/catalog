import type { CategoryPageInput } from "./dto/categoryDtos.js";
import { CategoryQueryWindowError } from "./categoryErrors.js";
import CategoryQueryRules from "./categoryQueryRules.js";

/** Ventana de la lista ya resuelta con sus valores por defecto. */
export type CategoryWindow = {
  readonly offset: number;
  readonly limit: number;
};

/** Precondiciones de los listados de categorías. */
export default class CategoryQueryGuard {
  /** Resuelve la ventana pedida o falla si no es válida. */
  static window(input: CategoryPageInput | undefined): CategoryWindow {
    const offset = input?.offset ?? CategoryQueryRules.defaultOffset;
    const limit = input?.limit ?? CategoryQueryRules.defaultLimit;

    if (
      !CategoryQueryRules.validOffset(offset) ||
      !CategoryQueryRules.validLimit(limit)
    ) {
      throw new CategoryQueryWindowError(offset, limit);
    }

    return { offset, limit };
  }
}
