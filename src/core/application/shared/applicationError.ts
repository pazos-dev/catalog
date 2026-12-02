/** Base de los errores de la capa de aplicación: casos de uso, no invariantes. */
export default abstract class ApplicationError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    // El nombre concreto: un log distingue CategoryNotFoundError de una falla técnica.
    this.name = new.target.name;
  }
}
