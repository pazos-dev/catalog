import CategoryGuard from "./categoryGuard.js";

/**
 * Agrupa productos y declara qué clasificaciones los describen.
 *
 * El constructor es la única puerta: cualquier categoría válida pasó por acá.
 * No tiene mutadores: para cambiarla se construye otra.
 */
export default class Category {
  private readonly _id: string;
  private readonly _name: string;
  private readonly _classificationIds: readonly string[];

  constructor(
    id: string,
    name: string,
    classificationIds: readonly string[] = [],
  ) {
    CategoryGuard.validId(id);
    CategoryGuard.validName(name);
    CategoryGuard.validClassificationIds(classificationIds);

    this._id = id;
    this._name = name;
    // Copia congelada: quien construye ya no puede romper el invariante por atrás.
    this._classificationIds = Object.freeze([...classificationIds]);
  }

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  get classificationIds(): readonly string[] {
    return this._classificationIds;
  }

  /** Indica si la categoría declara esa clasificación. */
  declaresClassification(classificationId: string): boolean {
    return this._classificationIds.includes(classificationId);
  }
}
