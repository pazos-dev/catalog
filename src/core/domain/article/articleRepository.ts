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
   * El sku es único en todo el catálogo: la aplicación lo consulta antes de
   * guardar y un adaptador real lo refuerza con un índice único.
   */
  findByVariantSku(sku: string): Promise<Article | null>;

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
