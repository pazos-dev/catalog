import type Product from "./product.js";

/** Puerto de persistencia de productos. Las lecturas devuelven solo productos vivos. */
export default abstract class ProductRepository {
  abstract findById(id: string): Product | null;

  abstract findAll(): readonly Product[];

  abstract save(product: Product): void;

  /**
   * Guarda el producto solo si el almacenado sigue siendo el que se leyó.
   * Devuelve falso cuando otra escritura lo reemplazó y por eso no guardó nada.
   */
  abstract saveIfUnchanged(previous: Product, next: Product): boolean;

  /**
   * Elimina el producto solo si el almacenado sigue siendo el que se leyó.
   * Devuelve falso cuando otra escritura lo reemplazó y por eso no eliminó nada.
   * Puede borrar la fila o marcarla: el motor solo deja de encontrarlo.
   */
  abstract removeIfUnchanged(previous: Product): boolean;
}
