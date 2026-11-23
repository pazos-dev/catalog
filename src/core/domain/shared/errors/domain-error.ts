/**
 * Base de los errores de negocio: los distingue de un fallo técnico.
 */
export abstract class DomainError extends Error {
  /** Código estable que identifica el error, sin depender del texto. */
  abstract readonly code: string;

  /**
   * @param message Texto legible del error.
   * @param options Causa original y otros datos del error.
   */
  protected constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}
