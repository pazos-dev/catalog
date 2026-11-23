import type { CreateProductDto } from './dto/index.js';
import { ProductRules } from './rules/index.js';
import { ProductClassificationValue } from './value-objects/index.js';

/** Artículo del catálogo: pertenece a una categoría que define sus clasificaciones. */
export class Product {
  readonly #id: string;
  readonly #name: string;
  readonly #categoryId: string;
  readonly #values: readonly ProductClassificationValue[];

  constructor(dto: CreateProductDto) {
    ProductRules.assertValid(dto);

    this.#id = dto.id;
    this.#name = dto.name;
    this.#categoryId = dto.categoryId;
    this.#values = Object.freeze((dto.values ?? []).map((value) => ProductClassificationValue.fromDto(value)));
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

  get values(): readonly ProductClassificationValue[] {
    return this.#values;
  }
}
