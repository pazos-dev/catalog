import { InvalidAttributeError } from "./attributeErrors.js";

/** Precondiciones del atributo. */
export default class AttributeGuard {
  static validId(id: string): void {
    if (id.trim() === "") {
      throw new InvalidAttributeError("el id no puede estar vacío");
    }
  }

  static validName(name: string): void {
    if (name.trim() === "") {
      throw new InvalidAttributeError("el nombre no puede estar vacío");
    }
  }
}
