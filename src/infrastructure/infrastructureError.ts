/**
 * Base de las fallas técnicas: las separa de los rechazos de negocio.
 *
 * Un adaptador que no puede cumplir el contrato —el esquema no coincide, una
 * restricción rechaza la escritura, la transacción no cierra— tira un error de
 * esta jerarquía con un `code` estable. Así quien llama distingue una carrera del
 * almacén de un defecto del motor por clase y por código, no por la prosa (S18).
 *
 * Vive en `infrastructure/` porque es la base de toda la capa, no de un adaptador:
 * el código concreto lo declara cada uno, igual que `DomainError` y
 * `ApplicationError` en las suyas.
 */
export default abstract class InfrastructureError extends Error {
  abstract readonly code: string;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    // El nombre concreto: un log distingue un rechazo del almacén de un bug del motor.
    this.name = new.target.name;
  }
}
