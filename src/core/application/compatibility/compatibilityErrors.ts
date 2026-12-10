import ApplicationError from "../shared/applicationError.js";

// Los constructores aceptan `options` para propagar la causa cuando el adaptador
// traduce una restricción del almacén a estos rechazos (S18). Es aditivo: ningún
// parámetro se mueve ni desaparece.

/** La compatibilidad que pide el caso de uso no existe. */
export class CompatibilityNotFoundError extends ApplicationError {
  readonly code = "COMPATIBILITY_NOT_FOUND";

  constructor(
    readonly compatibilityId: string,
    options?: ErrorOptions,
  ) {
    super(`No existe la compatibilidad ${compatibilityId}`, options);
  }
}

/**
 * El artículo ya declaró ese mismo enunciado (S7).
 *
 * El error nombra el artículo y no el enunciado: el duplicado se juzga por el
 * hecho completo —artículo, efecto y objetivo plegado—, y quien lo recibió
 * acaba de mandar los otros dos.
 */
export class CompatibilityAlreadyExistsError extends ApplicationError {
  readonly code = "COMPATIBILITY_ALREADY_EXISTS";

  constructor(
    readonly articleId: string,
    options?: ErrorOptions,
  ) {
    super(`El artículo ${articleId} ya declaró esa compatibilidad`, options);
  }
}

/** Un par del objetivo pide un atributo y ese atributo no existe en el motor. */
export class CompatibilityAttributeNotFoundError extends ApplicationError {
  readonly code = "ATTRIBUTE_NOT_FOUND";

  constructor(readonly attributeId: string) {
    super(`No existe el atributo ${attributeId}`);
  }
}
