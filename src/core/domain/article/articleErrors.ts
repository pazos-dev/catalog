import DomainError from "../shared/domainError.js";

/** Artículo cuyos datos violan un invariante del dominio. */
export class InvalidArticleError extends DomainError {
  readonly code = "ARTICLE_INVALID";

  constructor(readonly reason: string) {
    super(`Artículo inválido: ${reason}`);
  }
}

/**
 * El sku de una variante ya pertenece a otro artículo del catálogo.
 *
 * Es de dominio, no de aplicación: quien garantiza la unicidad es el adaptador
 * del puerto de artículos, que lo lanza al guardar (S21).
 */
export class SkuAlreadyExistsError extends DomainError {
  readonly code = "SKU_ALREADY_EXISTS";

  /**
   * Acepta la causa porque el adaptador lo construye al traducir la restricción
   * única del almacén (S18).
   */
  constructor(
    readonly sku: string,
    options?: ErrorOptions,
  ) {
    super(`Ya existe un artículo con el sku ${sku}`, options);
  }
}
