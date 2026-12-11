// Decisión del dueño (B, S22): el adaptador importa los dos errores de id de la capa
// de aplicación para poder lanzarlos. Se acepta esta dependencia antes que mover las
// clases y romper la jerarquía pública por segunda vez.
import {
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  ArticleStaleError,
} from "../core/application/article/articleErrors.js";
import type Article from "../core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../core/domain/article/articleErrors.js";
import {
  encodeArticleCursor,
  type ArticleCursor,
} from "../core/domain/article/articleCursor.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../core/domain/article/articleQuery.js";
import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type { ArticleState } from "../core/domain/article/articleRepository.js";
import { foldText } from "../core/domain/shared/foldText.js";
import {
  matchScoreOf,
  ordersByMatchScore,
  searchTokens,
} from "../core/domain/shared/searchTokens.js";

/** Artículo con su nombre plegado y sus coincidencias: se calculan una vez. */
interface MatchedArticle {
  readonly article: Article;
  readonly key: string;
  readonly score: number;
}

/**
 * El artículo con su nombre plegado y sus coincidencias, calculados una sola vez.
 *
 * El plegado es el mismo que usa el filtro del adaptador SQL sobre `name_folded`, así
 * que las dos implementaciones cuentan y ordenan igual (S10).
 */
const matchOf = (
  article: Article,
  tokens: readonly string[],
): MatchedArticle => {
  const key = foldText(article.name);

  return { article, key, score: matchScoreOf(key, tokens) };
};

/**
 * Orden de la página: más coincidencias primero, después nombre plegado e id (S3).
 *
 * Sin tokens el score vale cero para todos y la comparación empieza en el nombre: el
 * orden es el de siempre.
 */
const byMatches = (left: MatchedArticle, right: MatchedArticle): number => {
  if (left.score !== right.score) {
    return right.score - left.score;
  }

  if (left.key !== right.key) {
    return left.key < right.key ? -1 : 1;
  }

  if (left.article.id === right.article.id) {
    return 0;
  }

  return left.article.id < right.article.id ? -1 : 1;
};

/**
 * Orden sin score: nombre plegado y después id (S3, enmendada).
 *
 * Con un solo token el score no discrimina —vale lo mismo para todas las filas que
 * pasan el filtro—, así que la página se ordena como siempre y el cursor no lleva
 * score.
 */
const byName = (left: MatchedArticle, right: MatchedArticle): number => {
  if (left.key !== right.key) {
    return left.key < right.key ? -1 : 1;
  }

  if (left.article.id === right.article.id) {
    return 0;
  }

  return left.article.id < right.article.id ? -1 : 1;
};

/**
 * Indica si la fila va después de la posición que marca el cursor (S4).
 *
 * La comparación es la del keyset y va en el orden de la página: primero las
 * coincidencias —de mayor a menor— y después el nombre plegado y el id. Un cursor sin
 * score viene de una búsqueda sin tokens, así que todos los scores son cero y la
 * comparación arranca en el nombre.
 */
const afterCursor = (entry: MatchedArticle, cursor: ArticleCursor): boolean => {
  if (cursor.matchScore !== null && entry.score !== cursor.matchScore) {
    return entry.score < cursor.matchScore;
  }

  if (entry.key !== cursor.nameFolded) {
    return entry.key > cursor.nameFolded;
  }

  return entry.article.id > cursor.id;
};

/** La revisión del alta: el primer guardado de un artículo (S2). */
const FIRST_REVISION = 1;

/** Guarda los artículos en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryArticleRepository implements ArticleRepository {
  /** Índice `id → artículo con su revisión`: la fila y su columna de revisión. */
  private readonly stored = new Map<string, ArticleState>();
  /** Índice `sku → id`: el equivalente en memoria del índice único del catálogo. */
  private readonly skuOwner = new Map<string, string>();

  async findById(id: string): Promise<Article | null> {
    return (await this.stateOf(id))?.article ?? null;
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return this.stored.get(id) ?? null;
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    const articleId = this.skuOwner.get(sku);

    if (articleId === undefined) {
      return null;
    }

    return this.findById(articleId);
  }

  async insert(article: Article): Promise<void> {
    // El chequeo y la escritura corren en el mismo tick: sin `await` en el medio,
    // dos altas concurrentes del mismo id no pueden pasar las dos (S22).
    if (this.stored.has(article.id)) {
      throw new ArticleAlreadyExistsError(article.id);
    }

    this.write(article, FIRST_REVISION);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    // Orden de los rechazos (S6): sin artículo no hay revisión que juzgar, y con
    // la foto vencida el sku se juzga después —puede estar tomado justamente por
    // el cambio del otro escritor, así que mirarlo primero confunde—. Todo en el
    // mismo tick: entre el chequeo y la escritura no entra ningún otro escritor.
    const state = this.stored.get(article.id);

    if (state === undefined) {
      throw new ArticleNotFoundError(article.id);
    }

    if (state.revision !== expectedRevision) {
      throw new ArticleStaleError(article.id, expectedRevision);
    }

    this.write(article, state.revision + 1);
  }

  async remove(id: string): Promise<void> {
    this.releaseSkus(id);
    this.stored.delete(id);
  }

  /**
   * Chequea el sku y escribe, todo en el mismo tick, con la revisión ya decidida.
   *
   * La existencia del id y la revisión las miró la operación que llama, así que acá
   * solo falta el índice de sku: primero se comprueba, porque un rechazo no puede
   * dejar el índice a medio tocar.
   */
  private write(article: Article, revision: number): void {
    this.ensureSkusAreFree(article);

    // El artículo pudo dejar de usar skus: se liberan antes de reclamar los nuevos.
    this.releaseSkus(article.id);

    for (const variant of article.variants) {
      this.skuOwner.set(variant.sku, article.id);
    }

    this.stored.set(article.id, { article, revision });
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
    const tokens = searchTokens(filter.text);
    const counts = filter.counts ?? "exact";
    const cursor = filter.cursor ?? null;

    // Con un solo token el score no discrimina: se ordena por nombre (S3, enmendada).
    const scoreOrder = ordersByMatchScore(tokens);
    // Un solo plegado por artículo: el filtro, el score y el orden reusan la clave.
    const matched: MatchedArticle[] = [...this.stored.values()]
      .map(({ article }) => matchOf(article, tokens))
      // Algún token alcanza para entrar; sin tokens entran todos (S2).
      .filter((entry) => tokens.length === 0 || entry.score > 0)
      // Copia ordenada: el orden guardado no cambia por consultar.
      .sort(scoreOrder ? byMatches : byName);

    // Se lee una fila de más: si aparece, hay página siguiente (S5).
    const window =
      cursor === null
        ? matched.slice(filter.offset, filter.offset + filter.limit + 1)
        : matched
            .filter((entry) => afterCursor(entry, cursor))
            .slice(0, filter.limit + 1);
    const delivered = window.slice(0, filter.limit);
    const last = delivered[delivered.length - 1];

    return {
      items: delivered.map((entry) => entry.article),
      // Total del filtro completo, no el de la ventana devuelta.
      ...(counts === "exact"
        ? { total: matched.length, catalogTotal: this.stored.size }
        : {}),
      // La última página no emite cursor: no hay nada después (S5).
      nextCursor:
        window.length > filter.limit && last !== undefined
          ? encodeArticleCursor({
              // El score es parte de la posición sólo cuando ordena (S4).
              matchScore: scoreOrder ? last.score : null,
              nameFolded: last.key,
              id: last.article.id,
            })
          : null,
    };
  }
}
