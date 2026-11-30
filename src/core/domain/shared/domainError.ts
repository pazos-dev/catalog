/** Base de los errores de dominio: los separa de los fallos técnicos. */
export default abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    // El nombre concreto: un log distingue InvalidCategoryError de una falla técnica.
    this.name = new.target.name;
  }
}
