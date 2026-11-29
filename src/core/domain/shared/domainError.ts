/** Base de los errores de dominio: los separa de los fallos técnicos. */
export default abstract class DomainError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    // El nombre del error concreto: un log distingue InvalidProductError de una falla técnica.
    this.name = new.target.name;
  }
}
