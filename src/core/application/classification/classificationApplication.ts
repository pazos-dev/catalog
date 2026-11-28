import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Classification from "../../domain/classification/classification.js";
import ClassificationOption from "../../domain/classification/classificationOption.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import { newId } from "../shared/newId.js";
import ClassificationGuard from "./classificationGuard.js";
import type {
  ClassificationOptionInput,
  CreateClassificationInput,
  UpdateClassificationInput,
} from "./dto/classificationDtos.js";

/** Operaciones de la clasificación. */
export default class ClassificationApplication {
  constructor(
    private readonly _classifications: ClassificationRepository,
    private readonly _categories: CategoryRepository,
    private readonly _products: ProductRepository,
  ) {}

  create({
    id,
    name,
    options = [],
  }: CreateClassificationInput): Classification {
    const classification = new Classification(
      id ?? newId(),
      name,
      this.buildOptions(options),
    );
    this._classifications.save(classification);

    return classification;
  }

  find(id: string): Classification | null {
    return this._classifications.findById(id);
  }

  /** Devuelve la clasificación o falla si no existe. */
  require(id: string): Classification {
    return ClassificationGuard.existing(this._classifications, id);
  }

  /**
   * Actualiza nombre y opciones; un campo omitido conserva el actual. El nombre
   * no cambia si alguna categoría declara la clasificación, porque la llave del
   * registro plano se deriva de él, y ninguna opción en uso se puede quitar.
   * Falla si otra escritura reemplazó la clasificación leída.
   */
  update(
    classificationId: string,
    { name, options }: UpdateClassificationInput,
  ): Classification {
    const classification = ClassificationGuard.existing(
      this._classifications,
      classificationId,
    );
    const nextName = name ?? classification.name;
    const nextOptions =
      options === undefined
        ? classification.options
        : this.buildOptions(options);

    ClassificationGuard.validRenameUnused(
      this._categories.findAll(),
      classification,
      nextName,
    );
    ClassificationGuard.validRetainedOptions(
      this._products.findAll(),
      classification,
      nextOptions,
    );

    const next = new Classification(classification.id, nextName, nextOptions);

    ClassificationGuard.validUnchanged(
      this._classifications.saveIfUnchanged(classification, next),
      classification.id,
    );

    return next;
  }

  /** Elimina la clasificación; falla si una categoría todavía la declara. */
  remove(classificationId: string): void {
    const classification = ClassificationGuard.existing(
      this._classifications,
      classificationId,
    );

    ClassificationGuard.validRemovable(
      this._categories.findAll(),
      classification,
    );
    ClassificationGuard.validUnchanged(
      this._classifications.removeIfUnchanged(classification),
      classification.id,
    );
  }

  /** Construye las opciones del dominio; sin id, la aplicación genera uno. */
  private buildOptions(
    options: readonly ClassificationOptionInput[],
  ): readonly ClassificationOption[] {
    return options.map(
      (option) => new ClassificationOption(option.id ?? newId(), option.name),
    );
  }
}
