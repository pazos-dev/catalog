import type Article from "./article.js";
import type { ArticleFilter, ArticlePage } from "./articleQuery.js";

/**
 * Puerto de persistencia de artículos: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto.
 */
export default interface ArticleRepository {
  findById(id: string): Promise<Article | null>;

  /**
   * El artículo que lleva ese sku en alguna de sus variantes, o `null`.
   *
   * El sku es único en todo el catálogo: el adaptador lo refuerza con un índice
   * único en `save` (S21).
   */
  findByVariantSku(sku: string): Promise<Article | null>;

  /**
   * Guarda el artículo: lo crea o reemplaza el que tiene ese id.
   *
   * Puede rechazar con `SkuAlreadyExistsError` (`SKU_ALREADY_EXISTS`) cuando un
   * sku de sus variantes ya pertenece a **otro** artículo; los skus del propio
   * artículo no cuentan, porque en la actualización se reemplaza el juego
   * completo y siguen existiendo mientras se guarda. Rechaza antes de escribir:
   * un sku repetido no deja el artículo guardado ni pierde el que ya lo tenía.
   */
  save(article: Article): Promise<void>;

  /** El motor deja de encontrarlo; borrar o marcar la fila es del repositorio. */
  remove(id: string): Promise<void>;

  /**
   * Devuelve la ventana pedida más el total del mismo filtro.
   *
   * El adaptador filtra por `text` sobre el nombre sin distinguir mayúsculas ni
   * acentos, ordena por nombre plegado y desempata por `id` para que las páginas
   * sean estables. `total` cuenta el filtro completo, no la ventana, y
   * `catalogTotal` cuenta el catálogo entero sin filtro. Una ventana más allá
   * del total devuelve `items` vacío: no es un error.
   */
  search(filter: ArticleFilter): Promise<ArticlePage>;
}
