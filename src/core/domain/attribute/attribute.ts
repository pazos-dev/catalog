import AttributeGuard from "./attributeGuard.js";

/**
 * Atributo que describe a un producto: marca, modelo, color.
 *
 * El constructor es la única puerta: si tenés un Attribute, es válido.
 * El id y el nombre no cambian nunca; solo `createsVariant` se puede modificar.
 */
export default class Attribute {
  private readonly _id: string;
  private readonly _name: string;
  private _createsVariant: boolean;

  constructor(id: string, name: string, createsVariant: boolean = false) {
    AttributeGuard.validId(id);
    AttributeGuard.validName(name);

    this._id = id;
    this._name = name;
    this._createsVariant = createsVariant;
  }

  get id(): string {
    return this._id;
  }

  get name(): string {
    return this._name;
  }

  /** Verdadero cuando cada valor de este atributo abre una variante nueva. */
  get createsVariant(): boolean {
    return this._createsVariant;
  }

  /** Cambia si los valores de este atributo abren variantes nuevas. */
  setCreatesVariant(createsVariant: boolean): void {
    this._createsVariant = createsVariant;
  }
}
