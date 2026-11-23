/** Base de los errores de dominio: los separa de los fallos técnicos. */
export default abstract class DomainError extends Error {
  abstract readonly code: string;
}
