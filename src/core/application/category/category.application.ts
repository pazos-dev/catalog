import {
  Category,
  type CategoryRepository,
  type CreateCategoryDto,
} from '../../domain/index.js';

/** Casos de uso de la categoría. */
export class CategoryApplication {
  static create(dto: CreateCategoryDto, categories: CategoryRepository): Category {
    const category = new Category(dto);
    categories.save(category);

    return category;
  }

  static find(id: string, categories: CategoryRepository): Category | null {
    return categories.findById(id);
  }
}
