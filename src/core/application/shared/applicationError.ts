/** Base de los errores de la capa de aplicación: casos de uso, no invariantes. */
export default abstract class ApplicationError extends Error {
  abstract readonly code: string;

  /**
   * `options` reenvía la causa: traducir una falla técnica a un rechazo de la
   * aplicación no puede perder el error original (S18).
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    // El nombre concreto: un log distingue CategoryNotFoundError de una falla técnica.
    this.name = new.target.name;
  }
}
