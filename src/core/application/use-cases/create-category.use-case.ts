import {
  Category,
  CategoryRepository,
  type CreateCategoryDto,
} from '../../domain/index.js';

/** Crea una categoría y la deja guardada. */
export class CreateCategoryUseCase {
  readonly #categories: CategoryRepository;

  constructor(categories: CategoryRepository) {
    this.#categories = categories;
  }

  execute(dto: CreateCategoryDto): Category {
    const category = new Category(dto);
    this.#categories.save(category);

    return category;
  }
}
