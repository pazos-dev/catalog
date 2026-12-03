import type Product from "./product.js";

/**
 * Filtro de lectura que el adaptador resuelve: qué buscar y qué ventana.
 *
 * `offset` y `limit` llegan ya resueltos y validados por la aplicación: el
 * adaptador no decide la página, solo la corta.
 */
export interface ProductFilter {
  /** Texto a buscar en el nombre; ausente significa todos. */
  readonly text?: string;
  readonly offset: number;
  readonly limit: number;
}

/** Ventana de productos más el total del mismo filtro, no el de la ventana. */
export interface ProductPage {
  readonly items: readonly Product[];
  readonly total: number;
}
