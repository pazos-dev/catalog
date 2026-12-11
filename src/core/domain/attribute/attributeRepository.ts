import type Attribute from "./attribute.js";

/**
 * Puerto de persistencia de atributos: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto. Las lecturas devuelven solo atributos vivos.
 */
export default interface AttributeRepository {
  findById(id: string): Promise<Attribute | null>;

  findAll(): Promise<readonly Attribute[]>;

  save(attribute: Attribute): Promise<void>;

  /** El motor deja de encontrarlo; borrar o marcar la fila es del repositorio. */
  remove(id: string): Promise<void>;
}
