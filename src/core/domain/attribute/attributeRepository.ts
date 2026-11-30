import type Attribute from "./attribute.js";

/**
 * Puerto de persistencia de atributos: el motor no sabe dónde viven.
 *
 * Las lecturas devuelven solo atributos vivos.
 */
export default interface AttributeRepository {
  findById(id: string): Attribute | null;

  findAll(): readonly Attribute[];

  save(attribute: Attribute): void;

  /** El motor deja de encontrarlo; borrar o marcar la fila es del repositorio. */
  remove(id: string): void;
}
