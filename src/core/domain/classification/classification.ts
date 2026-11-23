import type { CreateClassificationDto } from './dto/index.js';
import { ClassificationRules } from './rules/index.js';

/** Eje de clasificación de un producto: marca, modelo, corte. */
export class Classification {
  readonly #id: string;
  readonly #name: string;

  constructor(dto: CreateClassificationDto) {
    ClassificationRules.assertValid(dto);

    this.#id = dto.id;
    this.#name = dto.name;
  }

  get id(): string {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  /** Compara por identidad: dos clasificaciones con el mismo id son la misma. */
  equals(other: Classification): boolean {
    return this.#id === other.#id;
  }
}
