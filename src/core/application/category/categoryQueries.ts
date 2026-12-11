import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import { resolvePage } from "../shared/searchPage.js";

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
