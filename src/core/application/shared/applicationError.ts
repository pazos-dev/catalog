/** Base de los errores de la capa de aplicación. */
export default abstract class ApplicationError extends Error {
  abstract readonly code: string;
}
