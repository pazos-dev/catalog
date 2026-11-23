import CategoryGuard from "./categoryGuard.js";

/** Agrupa productos y guarda los ids de las clasificaciones que habilita. */
export default class Category {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly classificationFieldIds: readonly string[] = [],
  ) {
    CategoryGuard.validId(id);
    CategoryGuard.validName(name);
    CategoryGuard.validClassificationIds(classificationFieldIds);
  }

  /** Indica si la categoría habilita esa clasificación. */
  declaresClassification(classificationId: string): boolean {
    return this.classificationFieldIds.includes(classificationId);
  }
}
