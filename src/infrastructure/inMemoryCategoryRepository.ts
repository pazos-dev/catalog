import type Category from "../core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../core/domain/category/categoryQuery.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import { foldText } from "../core/domain/shared/foldText.js";

/** Categoría con su nombre ya plegado: se pliega una vez y se reusa. */
interface FoldedCategory {
  readonly category: Category;
  readonly key: string;
}

/** Orden por nombre plegado, con desempate final por id: páginas estables. */
const byFoldedName = (left: FoldedCategory, right: FoldedCategory): number => {
  if (left.key !== right.key) {
    return left.key < right.key ? -1 : 1;
  }

  if (left.category.id === right.category.id) {
    return 0;
  }

  return left.category.id < right.category.id ? -1 : 1;
};

/** Guarda las categorías en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryCategoryRepository implements CategoryRepository {
  private readonly stored = new Map<string, Category>();

  async findById(id: string): Promise<Category | null> {
    return this.stored.get(id) ?? null;
  }

  async save(category: Category): Promise<void> {
    this.stored.set(category.id, category);
  }

  async remove(id: string): Promise<void> {
    this.stored.delete(id);
  }

  async search(filter: CategoryFilter): Promise<CategoryPage> {
    const folded = filter.text === undefined ? null : foldText(filter.text);

    // Un solo plegado por categoría: el filtro y el orden reusan la misma clave.
    const entries: FoldedCategory[] = [...this.stored.values()].map(
      (category) => ({ category, key: foldText(category.name) }),
    );

    // Copia ordenada: el orden guardado no cambia por consultar.
    const matches = entries
      .filter((entry) => folded === null || entry.key.includes(folded))
      .sort(byFoldedName);

    return {
      items: matches
        .slice(filter.offset, filter.offset + filter.limit)
        .map((entry) => entry.category),
      // Total del filtro completo, no el de la ventana devuelta.
      total: matches.length,
    };
  }
}
