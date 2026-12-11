import type Article from "./article.js";
import type { ArticleCursor } from "./articleCursor.js";

/** Cuánto cuenta el adaptador: `"exact"` cuenta, `"none"` evita la pasada (S7). */
export type ArticleCounts = "none" | "exact";

/**
 * Filtro de lectura que el adaptador resuelve: qué buscar y qué ventana.
 *
 * `offset`, `limit` y `cursor` llegan ya resueltos por la aplicación: el adaptador no
 * decide la página, solo la corta.
 *
 * La búsqueda se hace por tokens —el adaptador los saca de `text` con `searchTokens`—:
 * un artículo entra si **algún** token aparece como substring del nombre plegado (S2).
 * El orden es `match_score DESC, name_folded COLLATE "C", id COLLATE "C"` y, sin
 * tokens, el de siempre: `name_folded COLLATE "C", id COLLATE "C"` (S3). El costo de
 * ordenar por coincidencias lo acepta quien pide una búsqueda con tokens (S3, L8).
 */
export interface ArticleFilter {
  /** Texto a buscar en el nombre; ausente significa todos. */
  readonly text?: string;
  readonly offset: number;
  readonly limit: number;
  /** Posición desde donde seguir; con cursor, el desplazamiento no se aplica (S4). */
  readonly cursor?: ArticleCursor;
  /** Por omisión `"none"`: el llamador pide los conteos cuando los va a mostrar (S7). */
  readonly counts?: ArticleCounts;
}

/** Ventana de artículos con el total del filtro y el del catálogo completo. */
export interface ArticlePage {
  readonly items: readonly Article[];
  /** Coincidencias del filtro; ausente cuando se pidió no contar (S7). */
  readonly total?: number;
  /** Artículos del catálogo, sin aplicar el filtro; ausente sin conteos (S7). */
  readonly catalogTotal?: number;
  /** Cursor opaco de la página siguiente, o `null` si no queda nada (S5). */
  readonly nextCursor: string | null;
}
