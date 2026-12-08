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
   * único al insertar y al actualizar (S21).
   */
  findByVariantSku(sku: string): Promise<Article | null>;

  /**
   * Guarda un artículo nuevo, que todavía no tiene id en el catálogo.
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
   * Reemplaza el artículo que ya tiene ese id.
   *
   * Rechaza con `ARTICLE_NOT_FOUND` cuando el id no está guardado (S22) y con
   * `SkuAlreadyExistsError` (`SKU_ALREADY_EXISTS`) cuando un sku de sus variantes
   * ya pertenece a **otro** artículo; los skus del propio artículo no cuentan,
   * porque en la actualización se reemplaza el juego completo y siguen
   * existiendo mientras se guarda (S21). Rechaza antes de escribir.
   */
  update(article: Article): Promise<void>;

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
