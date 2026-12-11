import type Article from "./article.js";
import type { ArticleFilter, ArticlePage } from "./articleQuery.js";

/**
 * Foto del artículo guardado: el artículo y la revisión que lo acompaña.
 *
 * La revisión es del artículo entero, no de un campo ni de una variante: una
 * variante agregada, quitada, renombrada o con otro sku la sube igual que un
 * cambio de nombre (S2).
 */
export interface ArticleState {
  readonly article: Article;
  readonly revision: number;
}

/**
 * Puerto de persistencia de artículos: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto.
 */
export default interface ArticleRepository {
  /** El artículo tal como está guardado, para quien solo lee (S3). */
  findById(id: string): Promise<Article | null>;

  /**
   * El artículo guardado con su revisión, o `null`.
   *
   * La lee el que va a escribir, antes de mandar el `update`: la revisión es la
   * foto de lo que vio, y el adaptador la exige para no pisar a otro escritor (S3).
   */
  stateOf(id: string): Promise<ArticleState | null>;

  /**
   * El artículo que lleva ese sku en alguna de sus variantes, o `null`.
   *
   * El sku es único en todo el catálogo: el adaptador lo refuerza con un índice
   * único al insertar y al actualizar (S21).
   */
  findByVariantSku(sku: string): Promise<Article | null>;

  /**
   * Guarda un artículo nuevo, que todavía no tiene id en el catálogo, en la
   * revisión 1 (S2).
   *
   * Rechaza con `ARTICLE_ALREADY_EXISTS` cuando el id ya está guardado (S22) y
   * con `SkuAlreadyExistsError` (`SKU_ALREADY_EXISTS`) cuando un sku de sus
   * variantes ya pertenece a otro artículo (S21). Rechaza antes de escribir: no
   * deja el artículo guardado ni toca el índice de skus.
   *
   * Los rechazos se nombran por `code`, no por tipo: el error de id vive en la
   * capa de aplicación y el dominio no puede nombrarlo.
   */
  insert(article: Article): Promise<void>;

  /**
   * Reemplaza el artículo que ya tiene ese id y lo guarda en la revisión
   * siguiente: `expectedRevision + 1` (S2, S4).
   *
   * `expectedRevision` es la revisión que el escritor leyó con `stateOf`; es
   * obligatoria a propósito, porque una garantía opcional es una que alguien va
   * a olvidar (S4). Rechaza antes de escribir, en este orden (S6):
   *
   * 1. `ArticleNotFoundError` (`ARTICLE_NOT_FOUND`): el id no está guardado (S22).
   * 2. `ArticleStaleError` (`ARTICLE_STALE`): la revisión guardada no es la
   *    esperada; algo cambió desde la lectura.
   * 3. `SkuAlreadyExistsError` (`SKU_ALREADY_EXISTS`): un sku de sus variantes ya
   *    pertenece a **otro** artículo; los skus del propio artículo no cuentan,
   *    porque en la actualización se reemplaza el juego completo y siguen
   *    existiendo mientras se guarda (S21).
   *
   * El orden importa: juzgar el contenido de una foto vieja engaña, porque el sku
   * puede estar tomado justamente por el cambio que hizo el otro escritor (S6).
   */
  update(article: Article, expectedRevision: number): Promise<void>;

  /** El motor deja de encontrarlo; borrar o marcar la fila es del repositorio. */
  remove(id: string): Promise<void>;

  /**
   * Devuelve la ventana pedida y, si se piden, los conteos del mismo filtro (S7).
   *
   * El adaptador saca los tokens de `text` con `searchTokens` y entra el artículo que
   * coincide con **alguno** como substring del nombre plegado (S1, S2). El orden es
   * `match_score DESC, name_folded COLLATE "C", id COLLATE "C"` y, sin tokens —o con
   * uno solo, en el que el score no discrimina—, el de siempre: `name_folded COLLATE
   * "C", id COLLATE "C"`, para que las páginas sean estables (S3). `total` cuenta el
   * filtro completo, no la ventana, y `catalogTotal` cuenta el catálogo entero sin
   * filtro; con `counts: "none"` ninguna de las dos claves viaja. Una ventana más allá
   * del total devuelve `items` vacío: no es un error.
   *
   * La ventana se corta en `limit + 1` filas para saber si hay página siguiente y, si
   * la hay, `nextCursor` es la posición de la última fila entregada, ya codificada: el
   * llamador sólo la devuelve (S4, S5). Con `cursor`, la lectura empieza en esa
   * posición y `offset` no se aplica.
   */
  search(filter: ArticleFilter): Promise<ArticlePage>;
}
