import type { CreateCategoryDto } from './dto/index.js';
import { CategoryRules } from './rules/index.js';

/** Agrupa productos y guarda los ids de las clasificaciones que habilita. */
export class Category {
  readonly #id: string;
  readonly #name: string;
  readonly #classificationFieldIds: readonly string[];

  constructor(dto: CreateCategoryDto) {
    CategoryRules.assertValid(dto);

    this.#id = dto.id;
    this.#name = dto.name;
    this.#classificationFieldIds = Object.freeze([...(dto.classificationFieldIds ?? [])]);
  }

  get id(): string {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  get classificationFieldIds(): readonly string[] {
    return this.#classificationFieldIds;
  }
}
