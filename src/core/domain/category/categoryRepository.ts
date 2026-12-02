import type Category from "./category.js";

/**
 * Puerto de persistencia de categorías: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto.
 */
export default interface CategoryRepository {
  findById(id: string): Promise<Category | null>;

  save(category: Category): Promise<void>;

  /** El motor deja de encontrarla; borrar o marcar la fila es del repositorio. */
  remove(id: string): Promise<void>;
}
