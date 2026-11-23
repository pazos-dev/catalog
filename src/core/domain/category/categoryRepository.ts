import type Category from "./category.js";

/** Puerto de persistencia de categorías. */
export default abstract class CategoryRepository {
  abstract findById(id: string): Category | null;

  abstract save(category: Category): void;
}
