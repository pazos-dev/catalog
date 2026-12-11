import CategoryGuard from "./categoryGuard.js";

/**
 * Agrupa artículos y declara qué atributos los describen.
 *
 * El constructor es la única puerta: cualquier categoría válida pasó por acá.
 * No tiene mutadores: para cambiarla se construye otra.
 */
export default class Category {
  private readonly _id: string;
  private readonly _name: string;
  private readonly _attributeIds: readonly string[];

  constructor(id: string, name: string, attributeIds: readonly string[] = []) {
    CategoryGuard.validId(id);
    CategoryGuard.validName(name);
    CategoryGuard.validAttributeIds(attributeIds);

    this._id = id;
    this._name = name;
    // Copia congelada: quien construye ya no puede romper el invariante por atrás.
    this._attributeIds = Object.freeze([...attributeIds]);
  }

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  get attributeIds(): readonly string[] {
    return this._attributeIds;
  }

  /** Indica si la categoría declara ese atributo. */
  declaresAttribute(attributeId: string): boolean {
    return this._attributeIds.includes(attributeId);
  }
}
