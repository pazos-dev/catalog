import DomainError from "../shared/domainError.js";

/** Clasificación con datos que violan sus invariantes. */
export class InvalidClassificationError extends DomainError {
  readonly code = "CLASSIFICATION_INVALID";

  constructor(readonly reason: string) {
    super(`Clasificación inválida: ${reason}`);
  }
}
