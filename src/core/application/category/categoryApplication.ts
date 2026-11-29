import Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import type ClassificationRepository from "../../domain/classification/classificationRepository.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import ClassificationGuard from "../classification/classificationGuard.js";
import { newId } from "../shared/newId.js";
import CategoryGuard from "./categoryGuard.js";
import CategoryQueryGuard from "./categoryQueryGuard.js";
import CategoryQueryRules from "./categoryQueryRules.js";
import type {
  CategoryList,
  CategoryPageInput,
  CreateCategoryInput,
  SearchCategoriesInput,
  UpdateCategoryInput,
} from "./dto/categoryDtos.js";

/** Compone la ventana pedida con los valores por defecto. */
const windowOf = (input: CategoryPageInput | undefined) => ({
  offset: input?.offset ?? CategoryQueryRules.defaultOffset,
  limit: input?.limit ?? CategoryQueryRules.defaultLimit,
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

/** Operaciones de la categoría. */
export default class CategoryApplication {
  constructor(
    private readonly _categories: CategoryRepository,
    private readonly _classifications: ClassificationRepository,
    private readonly _products: ProductRepository,
  ) {}

  create({ id, name, classificationFieldIds }: CreateCategoryInput): Category {
    const category = new Category(id ?? newId(), name, classificationFieldIds);

    this.validClassificationFields(category);

    this._categories.save(category);

    return category;
  }

  find(id: string): Category | null {
    return this._categories.findById(id);
  }

  /** Devuelve la categoría o falla si no existe. */
  require(id: string): Category {
    return CategoryGuard.existing(this._categories, id);
  }

  /** Lista categorías por nombre, con el total del mismo filtro. */
  search(input: SearchCategoriesInput = {}): CategoryList {
    const window = windowOf(input.page);
    CategoryQueryGuard.validWindow(window);

    const matching = this._categories
      .findAll()
      .filter((category) =>
        CategoryQueryRules.matchesText(category.name, input.text ?? ""),
      )
      .sort(CategoryQueryRules.compareByName);

    return listed(matching, window);
  }

  /**
   * Actualiza nombre y clasificaciones declaradas; un campo omitido conserva el
   * actual. Las clasificaciones vuelven a validarse, así que un cambio inválido
   * no se guarda. Falla si otra escritura reemplazó la categoría leída.
   */
  update(
    categoryId: string,
    { name, classificationFieldIds }: UpdateCategoryInput,
  ): Category {
    const category = CategoryGuard.existing(this._categories, categoryId);
    const next = new Category(
      category.id,
      name ?? category.name,
      classificationFieldIds ?? category.classificationFieldIds,
    );

    this.validClassificationFields(next);

    CategoryGuard.validUnchanged(
      this._categories.saveIfUnchanged(category, next),
      category.id,
    );

    return next;
  }

  /** Elimina la categoría; falla si todavía tiene productos o si cambió antes. */
  remove(categoryId: string): void {
    const category = CategoryGuard.existing(this._categories, categoryId);

    CategoryGuard.validRemovable(this._products.findAll(), category);
    CategoryGuard.validUnchanged(
      this._categories.removeIfUnchanged(category),
      category.id,
    );
  }

  /**
   * Exige que cada clasificación declarada exista, que su nombre deje una llave
   * usable, que esa llave no choque con un campo fijo del registro plano y que
   * ninguna repita la llave de otra: dos clasificaciones con la misma llave
   * colapsarían en el mismo atributo. La comparación usa la llave derivada del
   * nombre, así que "Marca", "marca" y "MARCA" cuentan como la misma; el
   * nombre guardado queda como se escribió.
   */
  private validClassificationFields(category: Category): void {
    const keys = new Set<string>();

    for (const classificationId of category.classificationFieldIds) {
      const classification = ClassificationGuard.existing(
        this._classifications,
        classificationId,
      );

      CategoryGuard.validAttributeKey(category, classification);
      CategoryGuard.validUnreservedAttributeKey(category, classification);
      CategoryGuard.validUnrepeatedAttributeKey(category, classification, keys);
    }
  }
}
