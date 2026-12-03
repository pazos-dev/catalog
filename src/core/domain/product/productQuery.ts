import type Product from "./product.js";

/**
 * Filtro de lectura que el adaptador resuelve: qué buscar y qué ventana.
 *
 * `offset` y `limit` llegan ya validados por la aplicación: el adaptador no
 * decide la página, solo la corta.
 */
export interface ProductFilter {
  /** Texto a buscar en el nombre; ausente significa todos. */
  readonly text?: string;
  readonly offset: number;
  readonly limit: number;
}

/** Ventana de productos con el total del filtro y el del catálogo completo. */
export interface ProductPage {
  readonly items: readonly Product[];
  /** Coincidencias del filtro: el total que sirve para paginar. */
  readonly total: number;
  /** Productos del catálogo, sin aplicar el filtro. */
  readonly catalogTotal: number;
}
