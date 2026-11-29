import type Category from "../../domain/category/category.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type Classification from "../../domain/classification/classification.js";
import type Product from "../../domain/product/product.js";
import { attributeKey } from "../../domain/shared/attributeKey.js";
import {
  CategoryInUseError,
  CategoryNotFoundError,
  ConcurrentCategoryModificationError,
  EmptyAttributeKeyError,
  RepeatedClassificationNameError,
  ReservedClassificationNameError,
} from "./categoryErrors.js";
import CategoryRules from "./categoryRules.js";

/** Precondiciones de la categoría: dependen de lo que el repositorio guarda. */
export default class CategoryGuard {
  /** Devuelve la categoría guardada o falla si no existe. */
  static existing(categories: CategoryRepository, id: string): Category {
    const category = categories.findById(id);

    if (category === null) {
      throw new CategoryNotFoundError(id);
    }

    return category;
  }

  /** Exige que ningún producto pertenezca a la categoría. */
  static validRemovable(products: ProductRepository, category: Category): void {
    if (products.existsUsingCategory(category.id)) {
      throw new CategoryInUseError(category.id);
    }
  }

  /** Exige que la escritura haya aplicado sobre la categoría leída. */
  static validUnchanged(saved: boolean, categoryId: string): void {
    if (!saved) {
      throw new ConcurrentCategoryModificationError(categoryId);
    }
  }

  /** Exige que el nombre de la clasificación deje una llave usable. */
  static validAttributeKey(
    category: Category,
    classification: Classification,
  ): void {
    if (!CategoryRules.hasUsableAttributeKey(classification.name)) {
      throw new EmptyAttributeKeyError(category.id, classification.name);
    }
  }

  /** Exige que la llave no choque con un campo fijo del registro plano. */
  static validUnreservedAttributeKey(
    category: Category,
    classification: Classification,
  ): void {
    const key = attributeKey(classification.name);

    if (CategoryRules.isReservedAttributeKey(key)) {
      throw new ReservedClassificationNameError(
        category.id,
        classification.name,
        key,
      );
    }
  }

  /** Exige que la llave no se repita entre clasificaciones y la registra. */
  static validUnrepeatedAttributeKey(
    category: Category,
    classification: Classification,
    keys: Set<string>,
  ): void {
    const key = attributeKey(classification.name);

    if (CategoryRules.isAttributeKeyUsed(keys, key)) {
      throw new RepeatedClassificationNameError(
        category.id,
        classification.name,
      );
    }

    keys.add(key);
  }
}
