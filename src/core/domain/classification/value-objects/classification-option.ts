import type { CreateClassificationOptionDto } from '../dto/index.js';
import { ClassificationRules } from '../rules/index.js';

/** Opción predefinida de una clasificación. */
export class ClassificationOption {
  readonly #id: string;
  readonly #name: string;

  constructor(dto: CreateClassificationOptionDto) {
    ClassificationRules.assertValidOption(dto);

    this.#id = dto.id;
    this.#name = dto.name;
  }

  get id(): string {
    return this.#id;
  }

  get name(): string {
    return this.#name;
  }

  /** Compara por identidad: dos opciones con el mismo id son la misma. */
  equals(other: ClassificationOption): boolean {
    return this.#id === other.#id;
  }
}
