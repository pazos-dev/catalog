import type Category from "../../domain/category/category.js";
import type Classification from "../../domain/classification/classification.js";
import type ClassificationOption from "../../domain/classification/classificationOption.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type Product from "../../domain/product/product.js";
import {
  ClassificationInUseError,
  ClassificationNotFoundError,
  ClassificationRenameRefusedError,
  ConcurrentClassificationModificationError,
  UnknownClassificationOptionError,
} from "./classificationErrors.js";
import ClassificationRules from "./classificationRules.js";

/** Precondiciones de la clasificación: dependen de lo que el repositorio guarda. */
export default class ClassificationGuard {
  /** Devuelve la clasificación guardada o falla si no existe. */
  static existing(
    classifications: ClassificationRepository,
    id: string,
  ): Classification {
    const classification = classifications.findById(id);

    if (classification === null) {
      throw new ClassificationNotFoundError(id);
    }

    return classification;
  }

  /** Exige que la clasificación guardada declare la opción pedida. */
  /** Exige que la clasificación ya leída declare la opción, sin volver al repositorio. */
  static validOption(classification: Classification, optionId: string): void {
    if (!ClassificationRules.declaresOption(classification, optionId)) {
      throw new UnknownClassificationOptionError(classification.id, optionId);
    }
  }

  static validDeclaredOption(
    classifications: ClassificationRepository,
    classificationId: string,
    optionId: string,
  ): void {
    const classification = classifications.findById(classificationId);

    if (
      classification === null ||
      !ClassificationRules.declaresOption(classification, optionId)
    ) {
      throw new UnknownClassificationOptionError(classificationId, optionId);
    }
  }

  /** Exige que el nombre nuevo no cambie una clasificación que una categoría declara. */
  static validRenameUnused(
    categories: readonly Category[],
    classification: Classification,
    name: string,
  ): void {
    if (ClassificationRules.isRenameRefused(categories, classification, name)) {
      throw new ClassificationRenameRefusedError(classification.id, name);
    }
  }

  /** Exige que ninguna categoría declare la clasificación. */
  static validRemovable(
    categories: readonly Category[],
    classification: Classification,
  ): void {
    if (ClassificationRules.isDeclaredBy(categories, classification.id)) {
      throw new ClassificationInUseError(
        classification.id,
        "una categoría la declara",
      );
    }
  }

  /** Exige que el cambio conserve las opciones que algún producto usa. */
  static validRetainedOptions(
    products: ProductRepository,
    classification: Classification,
    options: readonly ClassificationOption[],
  ): void {
    const retained = new Set(options.map((option) => option.id));
    const removed = classification.options
      .filter((option) => !retained.has(option.id))
      .map((option) => option.id);

    if (removed.length === 0) {
      return;
    }

    if (products.firstUsedOption(classification.id, removed) !== null) {
      throw new ClassificationInUseError(
        classification.id,
        "un producto usa una opción que se quita",
      );
    }
  }

  /** Exige que la escritura haya aplicado sobre la clasificación leída. */
  static validUnchanged(saved: boolean, classificationId: string): void {
    if (!saved) {
      throw new ConcurrentClassificationModificationError(classificationId);
    }
  }
}
