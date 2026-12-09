import ApplicationError from "../shared/applicationError.js";

export class ArticleNotFoundError extends ApplicationError {
  readonly code = "ARTICLE_NOT_FOUND";

  constructor(readonly articleId: string) {
    super(`No existe el artículo ${articleId}`);
  }
}

export class ArticleAlreadyExistsError extends ApplicationError {
  readonly code = "ARTICLE_ALREADY_EXISTS";

  constructor(readonly articleId: string) {
    super(`Ya existe el artículo ${articleId}`);
  }
}

/**
 * La revisión esperada no es la guardada: otro escritor tocó el artículo (S4).
 *
 * La revisión es del artículo entero, así que una variante agregada, quitada,
 * renombrada o con otro sku la sube igual que un cambio de nombre (S2). Cuando el
 * rechazo llega de una escritura, no se escribió nada.
 */
export class ArticleStaleError extends ApplicationError {
  readonly code = "ARTICLE_STALE";

  constructor(
    readonly articleId: string,
    readonly expectedRevision: number,
  ) {
    super(
      `El artículo ${articleId} cambió: se esperaba la revisión ${expectedRevision}`,
    );
  }
}

/** Un valor pide un atributo por nombre y ese atributo no existe en el motor. */
export class AttributeNotFoundError extends ApplicationError {
  readonly code = "ATTRIBUTE_NOT_FOUND";

  constructor(readonly attributeName: string) {
    super(`No existe el atributo ${attributeName}`);
  }
}

/**
 * La actualización informa una variante con un id que el artículo no tiene.
 *
 * La identidad no se inventa: un id informado es la variante que ya existe, y
 * uno ajeno es un error del llamador (S20, L34).
 */
export class VariantNotFoundError extends ApplicationError {
  readonly code = "VARIANT_NOT_FOUND";

  constructor(
    readonly articleId: string,
    readonly variantId: string,
  ) {
    super(`No existe la variante ${variantId} en el artículo ${articleId}`);
  }
}
