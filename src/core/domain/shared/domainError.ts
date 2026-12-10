/** Base de los errores de dominio: los separa de los fallos técnicos. */
export default abstract class DomainError extends Error {
  abstract readonly code: string;

  /**
   * `options` reenvía la causa: traducir una falla técnica a un error de dominio
   * —el sku que rechazó el almacén— no puede perder el error original (S18).
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    // El nombre concreto: un log distingue InvalidCategoryError de una falla técnica.
    this.name = new.target.name;
  }
}
