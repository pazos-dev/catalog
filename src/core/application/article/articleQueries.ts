import type Article from "../../domain/article/article.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import { resolvePage } from "../shared/searchPage.js";

/** Página pedida por el llamador: las dos partes son opcionales. */
export interface ArticleSearchPage {
  readonly offset?: number;
  readonly limit?: number;
}

/** Pedido de lectura: qué buscar y qué ventana traer. */
export interface ArticleSearchInput {
  readonly text?: string;
  readonly page?: ArticleSearchPage;
}

/** Lectura resuelta: la ventana, el total del filtro y el del catálogo. */
export interface ArticleSearchResult {
  readonly items: readonly Article[];
  readonly total: number;
  readonly catalogTotal: number;
  readonly offset: number;
  readonly limit: number;
}

/**
 * Consultas de artículo: solo lectura, sin mutar nada.
 *
 * Normaliza la página, llama una sola vez al puerto y devuelve la ventana con
 * el total del filtro y el del catálogo entero. No lee categorías ni atributos,
 * y devuelve entidades `Article`, sin DTO ni mapper.
 */
export default class ArticleQueries {
  private readonly _articleRepository: ArticleRepository;

  constructor(articleRepository: ArticleRepository) {
    this._articleRepository = articleRepository;
  }

  async search(input: ArticleSearchInput): Promise<ArticleSearchResult> {
    const page = resolvePage(input.page);

    const found = await this._articleRepository.search({
      // `text` se omite cuando no vino: ausente es "todos", no vacío.
      ...(input.text === undefined ? {} : { text: input.text }),
      offset: page.offset,
      limit: page.limit,
    });

    return {
      items: found.items,
      total: found.total,
      catalogTotal: found.catalogTotal,
      offset: page.offset,
      limit: page.limit,
    };
  }
}
