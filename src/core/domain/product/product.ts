import type { CreateProductDto } from './dto/index.js';
import { ProductRules } from './rules/index.js';

/** Artículo del catálogo: pertenece a una categoría que define sus clasificaciones. */
export class Product {
  readonly #id: string;
  readonly #name: string;
  readonly #categoryId: string;

  constructor(dto: CreateProductDto) {
    ProductRules.assertValid(dto);

    this.#id = dto.id;
    this.#name = dto.name;
    this.#categoryId = dto.categoryId;
  }

  get id(): string {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  get categoryId(): string {
    return this.#categoryId;
  }
}
