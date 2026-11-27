import type Classification from "./classification.js";

/** Puerto de persistencia de clasificaciones. */
export default abstract class ClassificationRepository {
  abstract findById(id: string): Classification | null;

  abstract findAll(): readonly Classification[];

  abstract save(classification: Classification): void;

  /**
   * Guarda la clasificación solo si la almacenada sigue siendo la que se leyó.
   * Devuelve falso cuando otra escritura la reemplazó y por eso no guardó nada.
   */
  abstract saveIfUnchanged(
    previous: Classification,
    next: Classification,
  ): boolean;

  /**
   * Elimina la clasificación solo si la almacenada sigue siendo la que se leyó.
   * Devuelve falso cuando otra escritura la reemplazó y por eso no eliminó nada.
   */
  abstract removeIfUnchanged(previous: Classification): boolean;
}
