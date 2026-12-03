import ApplicationError from "../shared/applicationError.js";

/** La categoría que pide el caso de uso no existe. */
export class CategoryNotFoundError extends ApplicationError {
  readonly code = "CATEGORY_NOT_FOUND";

  constructor(readonly categoryId: string) {
    super(`No existe la categoría ${categoryId}`);
  }
}

/** La categoría que se quiere dar de alta ya existe. */
export class CategoryAlreadyExistsError extends ApplicationError {
  readonly code = "CATEGORY_ALREADY_EXISTS";

  constructor(readonly categoryId: string) {
    super(`Ya existe la categoría ${categoryId}`);
  }
}

// La página es una regla compartida por todas las consultas: vive en `shared/`.
export { InvalidPageError } from "../shared/invalidPageError.js";
