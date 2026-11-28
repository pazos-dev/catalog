import type { ClassificationPageInput } from "./dto/classificationDtos.js";
import { ClassificationQueryWindowError } from "./classificationErrors.js";
import ClassificationQueryRules from "./classificationQueryRules.js";

/** Ventana de la lista ya resuelta con sus valores por defecto. */
export type ClassificationWindow = {
  readonly offset: number;
  readonly limit: number;
};

/** Precondiciones de los listados de clasificaciones. */
export default class ClassificationQueryGuard {
  /** Resuelve la ventana pedida o falla si no es válida. */
  static window(
    input: ClassificationPageInput | undefined,
  ): ClassificationWindow {
    const offset = input?.offset ?? ClassificationQueryRules.defaultOffset;
    const limit = input?.limit ?? ClassificationQueryRules.defaultLimit;

    if (
      !ClassificationQueryRules.validOffset(offset) ||
      !ClassificationQueryRules.validLimit(limit)
    ) {
      throw new ClassificationQueryWindowError(offset, limit);
    }

    return { offset, limit };
  }
}
