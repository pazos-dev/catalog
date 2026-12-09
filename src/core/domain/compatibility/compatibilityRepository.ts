import type Compatibility from "./compatibility.js";
import type { CompatibilityValue } from "./compatibility.js";

/**
 * Puerto de persistencia de compatibilidades: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto.
 */
export default interface CompatibilityRepository {
  findById(id: string): Promise<Compatibility | null>;

  /** Los enunciados que declaró el artículo, en orden de alta. */
  findByArticleId(articleId: string): Promise<readonly Compatibility[]>;

  /**
   * Los enunciados que cubren el equipo, ordenados por id.
   *
   * Cubre cuando todos los pares del objetivo están en `values`, comparando
   * plegado; el objetivo vacío cubre cualquier equipo y siempre está (S8). No
   * recibe ventana: la cantidad de enunciados que hablan de un equipo está
   * acotada por los pares de ese equipo, y el veredicto se resuelve después, en
   * el dominio, porque la regla de especificidad no es del adaptador.
   */
  findMatching(
    values: readonly CompatibilityValue[],
  ): Promise<readonly Compatibility[]>;

  /**
   * Guarda un enunciado nuevo.
   *
   * Rechaza con `COMPATIBILITY_ALREADY_EXISTS` cuando el artículo ya declaró el
   * mismo efecto sobre el mismo objetivo plegado, sin importar el orden ni los
   * espacios (S7). Rechaza antes de escribir: no deja el enunciado guardado ni
   * toca los índices.
   */
  insert(compatibility: Compatibility): Promise<void>;

  /**
   * Quita el enunciado y sus índices.
   *
   * Rechaza con `COMPATIBILITY_NOT_FOUND` cuando el id no está guardado (S10).
   * Los rechazos se nombran por `code`, no por tipo: el adaptador importa el
   * error de la capa de aplicación, como ya hace el de artículo.
   */
  remove(id: string): Promise<void>;

  /**
   * Quita todos los enunciados del artículo, y ninguno de otro (S11).
   *
   * No falla si el artículo no declaró nada: es la limpieza de una baja.
   */
  removeByArticleId(articleId: string): Promise<void>;
}
