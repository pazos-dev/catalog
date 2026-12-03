import type Product from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import { resolvePage } from "../shared/searchPage.js";

/** Página pedida por el llamador: las dos partes son opcionales. */
export interface ProductSearchPage {
  readonly offset?: number;
  readonly limit?: number;
}

/** Pedido de lectura: qué buscar y qué ventana traer. */
export interface ProductSearchInput {
  readonly text?: string;
  readonly page?: ProductSearchPage;
}

/** Lectura resuelta: la ventana, el total del filtro y el del catálogo. */
export interface ProductSearchResult {
  readonly items: readonly Product[];
  readonly total: number;
  readonly catalogTotal: number;
  readonly offset: number;
  readonly limit: number;
}

/**
 * Consultas de producto: solo lectura, sin mutar nada.
 *
 * Normaliza la página, llama una sola vez al puerto y devuelve la ventana con
 * el total del filtro y el del catálogo entero. No lee categorías ni atributos,
 * y devuelve entidades `Product`, sin DTO ni mapper.
 */
export default class ProductQueries {
  private readonly _productRepository: ProductRepository;

  constructor(productRepository: ProductRepository) {
    this._productRepository = productRepository;
  }

  async search(input: ProductSearchInput): Promise<ProductSearchResult> {
    const page = resolvePage(input.page);

    const found = await this._productRepository.search({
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
