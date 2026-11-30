import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Classification from "../../domain/classification/classification.js";
import ClassificationOption from "../../domain/classification/classificationOption.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import { newId } from "../shared/newId.js";
import ClassificationGuard from "./classificationGuard.js";
import ClassificationQueryGuard from "./classificationQueryGuard.js";
import ClassificationQueryRules from "./classificationQueryRules.js";
import type {
  ClassificationList,
  ClassificationOptionInput,
  ClassificationOptionList,
  ClassificationPageInput,
  CreateClassificationInput,
  SearchClassificationOptionsInput,
  SearchClassificationsInput,
  UpdateClassificationInput,
} from "./dto/classificationDtos.js";

/** Compone la ventana pedida con los valores por defecto. */
const windowOf = (input: ClassificationPageInput | undefined) => ({
  offset: input?.offset ?? ClassificationQueryRules.defaultOffset,
  limit: input?.limit ?? ClassificationQueryRules.defaultLimit,
});

/** Arma la lista con la ventana pedida. */
const listed = <T>(
  items: readonly T[],
  window: { readonly offset: number; readonly limit: number },
) => ({
  items: items.slice(window.offset, window.offset + window.limit),
  total: items.length,
  offset: window.offset,
  limit: window.limit,
});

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
    varies = false,
  }: CreateClassificationInput): Classification {
    const classification = new Classification(
      id ?? newId(),
      name,
      this.buildOptions(options),
      varies,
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

  /** Lista clasificaciones por nombre, con el total del mismo filtro. */
  search(input: SearchClassificationsInput = {}): ClassificationList {
    const window = windowOf(input.page);
    ClassificationQueryGuard.validWindow(window);

    const matching = this._classifications
      .findAll()
      .filter((classification) =>
        ClassificationQueryRules.matchesText(
          classification.name,
          input.text ?? "",
        ),
      )
      .sort(ClassificationQueryRules.compareByName);

    return listed(matching, window);
  }

  /** Lista las opciones que declara la clasificación, ordenadas por nombre. */
  options(
    classificationId: string,
    input: SearchClassificationOptionsInput = {},
  ): ClassificationOptionList {
    const classification = ClassificationGuard.existing(
      this._classifications,
      classificationId,
    );
    const window = windowOf(input.page);
    ClassificationQueryGuard.validWindow(window);

    const matching = classification.options
      .filter((option) =>
        ClassificationQueryRules.matchesText(option.name, input.text ?? ""),
      )
      .sort(ClassificationQueryRules.compareByName);

    return listed(matching, window);
  }

  /**
   * Actualiza nombre y opciones; un campo omitido conserva el actual. El nombre
   * no cambia si alguna categoría declara la clasificación, porque la llave del
   * registro plano se deriva de él, y ninguna opción en uso se puede quitar.
   * Falla si otra escritura reemplazó la clasificación leída.
   */
  update(
    classificationId: string,
    { name, options, varies }: UpdateClassificationInput,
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
    const nextVaries = varies ?? classification.varies;

    ClassificationGuard.validRenameUnused(
      this._categories.findAll(),
      classification,
      nextName,
    );
    ClassificationGuard.validRetainedOptions(
      this._products,
      classification,
      nextOptions,
    );

    const next = new Classification(
      classification.id,
      nextName,
      nextOptions,
      nextVaries,
    );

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
