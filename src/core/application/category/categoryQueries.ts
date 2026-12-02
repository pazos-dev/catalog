import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import { InvalidPageError } from "./categoryErrors.js";

/** Página pedida por el llamador: las dos partes son opcionales. */
export interface CategorySearchPage {
  readonly offset?: number;
  readonly limit?: number;
}

/** Pedido de lectura: qué buscar y qué ventana traer. */
export interface CategorySearchInput {
  readonly text?: string;
  readonly page?: CategorySearchPage;
}

/** Lectura resuelta: la ventana devuelta y el total del mismo filtro. */
export interface CategorySearchResult {
  readonly items: readonly Category[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/** Ventana ya validada: el adaptador solo la corta, no la decide. */
interface ResolvedPage {
  readonly offset: number;
  readonly limit: number;
}

const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;
const DEFAULT_OFFSET = 0;

/** Límite resuelto: por defecto 20, y fuera de 1..100 es error, no recorte. */
const resolveLimit = (limit: number | undefined): number => {
  if (limit === undefined) {
    return DEFAULT_LIMIT;
  }

  if (!Number.isInteger(limit) || limit < MIN_LIMIT || limit > MAX_LIMIT) {
    throw new InvalidPageError(
      `el límite ${limit} debe ser un entero entre ${MIN_LIMIT} y ${MAX_LIMIT}`,
    );
  }

  return limit;
};

/** Desplazamiento resuelto: por defecto 0, y negativo o no entero es error. */
const resolveOffset = (offset: number | undefined): number => {
  if (offset === undefined) {
    return DEFAULT_OFFSET;
  }

  if (!Number.isInteger(offset) || offset < 0) {
    throw new InvalidPageError(
      `el desplazamiento ${offset} debe ser un entero mayor o igual a 0`,
    );
  }

  return offset;
};

/** La página viaja resuelta al puerto: el adaptador no aplica reglas propias. */
const resolvePage = (page: CategorySearchPage | undefined): ResolvedPage => ({
  offset: resolveOffset(page?.offset),
  limit: resolveLimit(page?.limit),
});

/**
 * Consultas de categoría: solo lectura, sin mutar nada.
 *
 * Una sola operación, `search`, que normaliza la página, llama una sola vez al
 * puerto y devuelve la ventana con el total del mismo filtro. No resuelve ni
 * crea atributos: la lectura no toca el puerto de atributos. Devuelve entidades
 * `Category`, sin DTO ni mapper.
 */
export default class CategoryQueries {
  private readonly _categoryRepository: CategoryRepository;

  constructor(categoryRepository: CategoryRepository) {
    this._categoryRepository = categoryRepository;
  }

  async search(input: CategorySearchInput): Promise<CategorySearchResult> {
    // Se valida la página antes de leer: una página inválida no llega al puerto.
    const page = resolvePage(input.page);

    const found = await this._categoryRepository.search({
      // `text` se omite cuando no vino: ausente es "todas", no vacío.
      ...(input.text === undefined ? {} : { text: input.text }),
      offset: page.offset,
      limit: page.limit,
    });

    return {
      items: found.items,
      total: found.total,
      offset: page.offset,
      limit: page.limit,
    };
  }
}
