import type { CreateClassificationDto } from './dto/index.js';
import { ClassificationRules } from './rules/index.js';
import { ClassificationOption } from './value-objects/index.js';

/** Eje de clasificación de un producto: marca, modelo, corte. */
export class Classification {
  readonly #id: string;
  readonly #name: string;
  readonly #options: readonly ClassificationOption[];

  constructor(dto: CreateClassificationDto) {
    ClassificationRules.assertValid(dto);

    this.#id = dto.id;
    this.#name = dto.name;
    this.#options = Object.freeze(
      (dto.options ?? []).map((option) => new ClassificationOption(option)),
    );
  }

  get id(): string {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  get options(): readonly ClassificationOption[] {
    return this.#options;
  }

  /** Compara por identidad: dos clasificaciones con el mismo id son la misma. */
  equals(other: Classification): boolean {
    return this.#id === other.#id;
  }
}
