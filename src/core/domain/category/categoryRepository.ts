import type Category from "./category.js";

/** Puerto de persistencia de categorías. Las lecturas devuelven solo categorías vivas. */
export default abstract class CategoryRepository {
  abstract findById(id: string): Category | null;

  abstract findAll(): readonly Category[];

  abstract save(category: Category): void;

  /**
   * Guarda la categoría solo si la almacenada sigue siendo la que se leyó.
   * Devuelve falso cuando otra escritura la reemplazó y por eso no guardó nada.
   */
  abstract saveIfUnchanged(previous: Category, next: Category): boolean;

  /**
   * Elimina la categoría solo si la almacenada sigue siendo la que se leyó.
   * Devuelve falso cuando otra escritura la reemplazó y por eso no eliminó nada.
   * Puede borrar la fila o marcarla: el motor solo deja de encontrarla.
   */
  abstract removeIfUnchanged(previous: Category): boolean;
}
