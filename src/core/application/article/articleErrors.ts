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
