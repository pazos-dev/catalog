import type Article from "../core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../core/domain/article/articleErrors.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../core/domain/article/articleQuery.js";
import type ArticleRepository from "../core/domain/article/articleRepository.js";
import { foldText } from "../core/domain/shared/foldText.js";

/** Artículo con su nombre ya plegado: se pliega una vez y se reusa. */
interface FoldedArticle {
  readonly article: Article;
  readonly key: string;
}

/** Orden por nombre plegado, con desempate final por id: páginas estables. */
const byFoldedName = (left: FoldedArticle, right: FoldedArticle): number => {
  if (left.key !== right.key) {
    return left.key < right.key ? -1 : 1;
  }

  if (left.article.id === right.article.id) {
    return 0;
  }

  return left.article.id < right.article.id ? -1 : 1;
};

/** Guarda los artículos en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryArticleRepository implements ArticleRepository {
  private readonly stored = new Map<string, Article>();
  /** Índice `sku → id`: el equivalente en memoria del índice único del catálogo. */
  private readonly skuOwner = new Map<string, string>();

  async findById(id: string): Promise<Article | null> {
    return this.stored.get(id) ?? null;
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    const articleId = this.skuOwner.get(sku);

    if (articleId === undefined) {
      return null;
    }

    return this.stored.get(articleId) ?? null;
  }

  async save(article: Article): Promise<void> {
    // Primero se comprueba: un rechazo no puede dejar el índice a medio tocar.
    this.ensureSkusAreFree(article);

    // El artículo pudo dejar de usar skus: se liberan antes de reclamar los nuevos.
    this.releaseSkus(article.id);

    for (const variant of article.variants) {
      this.skuOwner.set(variant.sku, article.id);
    }

    this.stored.set(article.id, article);
  }

  async remove(id: string): Promise<void> {
    this.releaseSkus(id);
    this.stored.delete(id);
  }

  /** El sku es único en todo el catálogo: el de otro artículo es un rechazo. */
  private ensureSkusAreFree(article: Article): void {
    for (const variant of article.variants) {
      const ownerId = this.skuOwner.get(variant.sku);

      if (ownerId !== undefined && ownerId !== article.id) {
        throw new SkuAlreadyExistsError(variant.sku);
      }
    }
  }

  /** Suelta todos los skus que el índice le atribuye a ese artículo. */
  private releaseSkus(articleId: string): void {
    for (const [sku, ownerId] of this.skuOwner) {
      if (ownerId === articleId) {
        this.skuOwner.delete(sku);
      }
    }
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    const folded = filter.text === undefined ? null : foldText(filter.text);

    // Un solo plegado por artículo: el filtro y el orden reusan la misma clave.
    const entries: FoldedArticle[] = [...this.stored.values()].map(
      (article) => ({ article, key: foldText(article.name) }),
    );

    // Copia ordenada: el orden guardado no cambia por consultar.
    const matches = entries
      .filter((entry) => folded === null || entry.key.includes(folded))
      .sort(byFoldedName);

    return {
      items: matches
        .slice(filter.offset, filter.offset + filter.limit)
        .map((entry) => entry.article),
      // Total del filtro completo, no el de la ventana devuelta.
      total: matches.length,
      // Sin filtro: cuántos artículos hay en el catálogo.
      catalogTotal: this.stored.size,
    };
  }
}
