import DomainError from "../shared/domainError.js";

/**
 * Compatibilidad cuyos datos violan un invariante del dominio.
 *
 * Cubre las dos formas que juzga el agregado: el enunciado que se declara y el
 * equipo contra el que se resuelve. Los dos son "lo que describe a un equipo",
 * así que la misma regla los rechaza con el mismo código.
 */
export class InvalidCompatibilityError extends DomainError {
  readonly code = "COMPATIBILITY_INVALID";

  constructor(readonly reason: string) {
    super(`Compatibilidad inválida: ${reason}`);
  }
}
