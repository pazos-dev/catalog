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

/** El sku de una variante ya pertenece a otro artículo del catálogo. */
export class SkuAlreadyExistsError extends ApplicationError {
  readonly code = "SKU_ALREADY_EXISTS";

  constructor(readonly sku: string) {
    super(`Ya existe un artículo con el sku ${sku}`);
  }
}
