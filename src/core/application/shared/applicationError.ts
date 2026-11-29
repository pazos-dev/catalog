/** Base de los errores de la capa de aplicación. */
export default abstract class ApplicationError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    // El nombre del error concreto: un log distingue ProductNotFoundError de SkuInUseError.
    this.name = new.target.name;
  }
}
