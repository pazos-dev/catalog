import ApplicationError from "./applicationError.js";

/** El cursor no se decodifica o no corresponde a la búsqueda pedida (S11). */
export class InvalidCursorError extends ApplicationError {
  readonly code = "CURSOR_INVALID";

  constructor(readonly problem: string) {
    super(`Cursor inválido: ${problem}`);
  }
}
