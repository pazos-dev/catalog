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

/** Lectura resuelta: la ventana devuelta y el total del mismo filtro. */
export interface ProductSearchResult {
  readonly items: readonly Product[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/**
 * Consultas de producto: solo lectura, sin mutar nada.
 *
 * Una sola operación, `search`, que normaliza la página, llama una sola vez al
 * puerto y devuelve la ventana con el total del mismo filtro. No resuelve ni
 * lee categorías ni atributos: la lectura de productos no toca esos puertos.
 * Devuelve entidades `Product`, sin DTO ni mapper.
 */
export default class ProductQueries {
  private readonly _productRepository: ProductRepository;

  constructor(productRepository: ProductRepository) {
    this._productRepository = productRepository;
  }

  async search(input: ProductSearchInput): Promise<ProductSearchResult> {
    // Se valida la página antes de leer: una página inválida no llega al puerto.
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
      offset: page.offset,
      limit: page.limit,
    };
  }
}
