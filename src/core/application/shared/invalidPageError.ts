import ApplicationError from "./applicationError.js";

/** La página pedida no es válida: el motor no recorta en silencio. */
export class InvalidPageError extends ApplicationError {
  readonly code = "PAGE_INVALID";

  constructor(readonly problem: string) {
    super(`Página inválida: ${problem}`);
  }
}
