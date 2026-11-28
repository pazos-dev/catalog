import ApplicationError from "../shared/applicationError.js";

/** La ventana pedida para un listado de clasificaciones no es válida. */
export class ClassificationQueryWindowError extends ApplicationError {
  readonly code = "CLASSIFICATION_QUERY_WINDOW_INVALID";

  constructor(
    readonly offset: number,
    readonly limit: number,
  ) {
    super(
      `La ventana del listado no es válida: offset ${offset}, límite ${limit}`,
    );
  }
}

/** La clasificación pedida no existe. */
export class ClassificationNotFoundError extends ApplicationError {
  readonly code = "CLASSIFICATION_NOT_FOUND";

  constructor(readonly classificationId: string) {
    super(`No existe la clasificación ${classificationId}`);
  }
}

/** La clasificación no declara la opción pedida. */
export class UnknownClassificationOptionError extends ApplicationError {
  readonly code = "CLASSIFICATION_OPTION_NOT_FOUND";

  constructor(
    readonly classificationId: string,
    readonly optionId: string,
  ) {
    super(
      `La clasificación ${classificationId} no declara la opción ${optionId}`,
    );
  }
}

/** La clasificación está referenciada y el cambio pedido rompería esa referencia. */
export class ClassificationInUseError extends ApplicationError {
  readonly code = "CLASSIFICATION_IN_USE";

  constructor(
    readonly classificationId: string,
    readonly reason: string,
  ) {
    super(`La clasificación ${classificationId} está en uso: ${reason}`);
  }
}

/** El nombre de la clasificación deriva la llave del registro plano y no se puede cambiar. */
export class ClassificationRenameRefusedError extends ApplicationError {
  readonly code = "CLASSIFICATION_RENAME_REFUSED";

  constructor(
    readonly classificationId: string,
    readonly newName: string,
  ) {
    super(
      `La clasificación ${classificationId} no se puede renombrar a ${newName}: una categoría la declara`,
    );
  }
}

/** La clasificación guardada cambió entre la lectura y la escritura. */
export class ConcurrentClassificationModificationError extends ApplicationError {
  readonly code = "CLASSIFICATION_CONCURRENT_MODIFICATION";

  constructor(readonly classificationId: string) {
    super(
      `La clasificación ${classificationId} cambió antes de guardar los cambios`,
    );
  }
}
