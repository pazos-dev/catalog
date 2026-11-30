import type Category from "./category.js";

/**
 * Puerto de persistencia de categorías: el motor no sabe dónde viven.
 *
 * Solo lo que un agregado necesita. Enumerar y paginar son consultas, así que
 * viven en el puerto de lectura de la capa de aplicación, no acá.
 */
export default interface CategoryRepository {
  findById(id: string): Category | null;

  save(category: Category): void;

  /** El motor deja de encontrarla; borrar o marcar la fila es del repositorio. */
  remove(id: string): void;
}
