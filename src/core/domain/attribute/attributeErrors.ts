import DomainError from "../shared/domainError.js";

/** Atributo cuyos datos violan un invariante del dominio. */
export class InvalidAttributeError extends DomainError {
  readonly code = "ATTRIBUTE_INVALID";

  constructor(readonly reason: string) {
    super(`Atributo inválido: ${reason}`);
  }
}
