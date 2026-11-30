import ClassificationGuard from "./classificationGuard.js";
import type ClassificationOption from "./classificationOption.js";

/** Clasificación de un producto: marca, modelo, corte. */
export default class Classification {
  constructor(
    readonly id: string,
    readonly name: string,
    readonly options: readonly ClassificationOption[] = [],
    /** Verdadero cuando sus opciones crean las variantes del producto. */
    readonly varies: boolean = false,
  ) {
    ClassificationGuard.validId(id);
    ClassificationGuard.validName(name);
    ClassificationGuard.validOptions(options);
    ClassificationGuard.validVaries(varies, options);
  }

  /** Indica si la clasificación declara esa opción entre las suyas. */
  declaresOption(optionId: string): boolean {
    return this.options.some((option) => option.id === optionId);
  }
}
