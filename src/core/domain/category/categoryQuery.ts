import type Category from "./category.js";

/**
 * Filtro de lectura que el adaptador resuelve: qué buscar y qué ventana.
 *
 * `offset` y `limit` llegan ya resueltos y validados por la aplicación: el
 * adaptador no decide la página, solo la corta.
 */
export interface CategoryFilter {
  /** Texto a buscar en el nombre; ausente significa todas. */
  readonly text?: string;
  readonly offset: number;
  readonly limit: number;
}

/** Ventana de categorías más el total del mismo filtro, no el de la ventana. */
export interface CategoryPage {
  readonly items: readonly Category[];
  readonly total: number;
}
