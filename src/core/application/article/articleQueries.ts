import type Article from "../../domain/article/article.js";
import {
  decodeArticleCursor,
  type ArticleCursor,
} from "../../domain/article/articleCursor.js";
import type {
  ArticleCounts,
  ArticlePage,
} from "../../domain/article/articleQuery.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import type Compatibility from "../../domain/compatibility/compatibility.js";
import type { CompatibilityValue } from "../../domain/compatibility/compatibility.js";
import Equipment from "../../domain/compatibility/compatibilityEquipment.js";
import type CompatibilityRepository from "../../domain/compatibility/compatibilityRepository.js";
import {
  resolveVerdict,
  type CompatibilityVerdict,
} from "../../domain/compatibility/compatibilityVerdict.js";
import {
  ordersByMatchScore,
  searchTokens,
} from "../../domain/shared/searchTokens.js";
import InMemoryArticleSearchCountCache from "./inMemoryArticleSearchCountCache.js";
import { resolvePage } from "../shared/searchPage.js";
import { InvalidCursorError } from "../shared/invalidCursorError.js";
import { InvalidPageError } from "../shared/invalidPageError.js";
import { groupStatementsByArticle } from "../shared/compatibilityGroups.js";
import {
  countCacheKeyOf,
  type ArticleSearchCountCacheOptions,
} from "./articleSearchCountCache.js";

/** Página pedida por el llamador: las tres partes son opcionales. */
export interface ArticleSearchPage {
  readonly offset?: number;
  readonly limit?: number;
  /** Cursor que emitió una página anterior; el llamador lo devuelve tal cual (S4). */
  readonly cursor?: string;
}

/** Equipo sobre el que se pregunta: los pares que describen el aparato (S24). */
export interface ArticleCompatibilityRequest {
  readonly values: readonly CompatibilityValue[];
}

/** Lo que el artículo declara sobre el equipo pedido, ya con veredicto (S24). */
export interface ArticleCompatibility {
  readonly verdict: CompatibilityVerdict;
  /** Sólo los enunciados que cubren el equipo, no todos los del artículo. */
  readonly statements: readonly Compatibility[];
}

/** Un artículo de la ventana y, si se pidió, lo que declara sobre el equipo. */
export interface ArticleSearchItem {
  readonly article: Article;
  /**
   * Ausente cuando el artículo no se pronuncia sobre el equipo: no decir nada
   * no es lo mismo que declararse incompatible (S24).
   */
  readonly compatibilities?: ArticleCompatibility;
}

/** Pedido de lectura: qué buscar, qué ventana traer y de qué equipo hablar. */
export interface ArticleSearchInput {
  readonly text?: string;
  readonly page?: ArticleSearchPage;
  readonly compatibilities?: ArticleCompatibilityRequest;
  /**
   * Conteos pedidos: `"none"` (el default) no cuenta y `"exact"` cuenta y cachea (S7).
   *
   * El default es el que no le cobra la pasada completa a una página que no muestra los
   * números: pedirlos es opt-in (L12).
   */
  readonly counts?: ArticleCounts;
}

/** Lectura resuelta: la ventana, el total del filtro y el del catálogo. */
export interface ArticleSearchResult {
  readonly items: readonly ArticleSearchItem[];
  /** Ausente con `counts: "none"`: no viaja una cuenta que nadie pidió (S7). */
  readonly total?: number;
  readonly catalogTotal?: number;
  readonly offset: number;
  readonly limit: number;
  /** Cursor opaco de la página siguiente, o `null` en la última (S5). */
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

/** Los dos conteos de una página, cuando se pidieron (S7). */
export interface ArticleSearchCounts {
  readonly total: number;
  readonly catalogTotal: number;
}

/**
 * Los conteos que el adaptador entregó, o `null` si no los contó (S7).
 *
 * Contar es opcional, así que las dos claves viajan juntas o no viajan: media cuenta
 * no es una respuesta, es un descuido.
 */
const countsOf = (found: ArticlePage): ArticleSearchCounts | null =>
  found.total === undefined || found.catalogTotal === undefined
    ? null
    : { total: found.total, catalogTotal: found.catalogTotal };

/** Cuánto vale por defecto un conteo cacheado, en segundos (S8). */
export const DEFAULT_COUNT_TTL_SECONDS = 30;

/**
 * Consultas de artículo: solo lectura, sin mutar nada.
 *
 * Normaliza la página, llama una sola vez al puerto de artículo y devuelve la
 * ventana con el total del filtro y el del catálogo entero. No lee categorías
 * ni atributos, y devuelve entidades `Article`, sin DTO ni mapper.
 *
 * También recibe el puerto de compatibilidad porque el llamador pidió **una**
 * respuesta con el artículo y lo que sirve (S24): la alternativa sería una
 * lectura por artículo, que es justo el costo que la spec evita. El puerto se
 * lee una sola vez por página, y sólo si el pedido trae el equipo.
 *
 * La caché de conteos es un tercer puerto opcional (S8). Por omisión el motor arma una
 * en el proceso: pedir conteos no puede pagar la pasada completa en cada página.
 */
export default class ArticleQueries {
  private readonly _articleRepository: ArticleRepository;
  private readonly _compatibilityRepository: CompatibilityRepository;
  private readonly _countCache: ArticleSearchCountCacheOptions | null;

  constructor(
    articleRepository: ArticleRepository,
    compatibilityRepository: CompatibilityRepository,
    countCache?: ArticleSearchCountCacheOptions | null,
  ) {
    this._articleRepository = articleRepository;
    this._compatibilityRepository = compatibilityRepository;
    // Sin caché explícita el motor cachea en el proceso: pedir conteos no puede costar
    // la pasada completa en cada página (S8). `null` la apaga.
    this._countCache =
      countCache === undefined
        ? {
            cache: new InMemoryArticleSearchCountCache(),
            ttlSeconds: DEFAULT_COUNT_TTL_SECONDS,
          }
        : countCache;
  }

  async search(input: ArticleSearchInput): Promise<ArticleSearchResult> {
    // El equipo se resuelve antes de leer: un equipo inválido no llega a ningún
    // puerto, ni siquiera para contar (S24).
    const requested = input.compatibilities;
    const equipment =
      requested === undefined ? null : Equipment.from(requested.values);
    const page = resolvePage(input.page);
    const tokens = searchTokens(input.text);
    // El cursor se juzga antes de leer: uno de otra búsqueda no llega al puerto (S11).
    const cursor = this.cursorOf(input.page?.cursor, tokens);
    const counts = input.counts ?? "none";
    const offset = this.offsetOf(page.offset, cursor);
    const key = countCacheKeyOf(tokens);
    // Sin conteos pedidos no hay nada que cachear; con ellos, la caché puede
    // ahorrarse la pasada completa (S7, S8).
    const cached = counts === "exact" ? await this.readCounts(key) : null;

    const found = await this._articleRepository.search({
      // `text` se omite cuando no vino: ausente es "todos", no vacío.
      ...(input.text === undefined ? {} : { text: input.text }),
      offset,
      limit: page.limit,
      ...(cursor === null ? {} : { cursor }),
      // Con los conteos en la mano, el adaptador no vuelve a contar (S7).
      counts: cached === null ? counts : "none",
    });
    const counted = cached ?? countsOf(found);

    if (cached === null && counted !== null) {
      await this.writeCounts(key, counted);
    }

    return {
      items:
        equipment === null || requested === undefined
          ? found.items.map((article) => ({ article }))
          : await this.itemsWithCompatibilities(
              found.items,
              equipment,
              requested.values,
            ),
      ...(counted === null
        ? {}
        : { total: counted.total, catalogTotal: counted.catalogTotal }),
      offset,
      limit: page.limit,
      nextCursor: found.nextCursor,
      hasMore: found.nextCursor !== null,
    };
  }

  /**
   * Los conteos guardados para esa clave, o `null` si no hay entrada.
   *
   * Por defecto hay caché: pedir conteos no puede pagar la pasada completa cada vez.
   * Un llamador que quiera el número siempre fresco pasa `null` al constructor (S8).
   */
  private async readCounts(key: string): Promise<ArticleSearchCounts | null> {
    return this._countCache === null
      ? null
      : await this._countCache.cache.read(key);
  }

  /** Guarda los conteos con el TTL que eligió el llamador, si hay caché (S8). */
  private async writeCounts(
    key: string,
    value: ArticleSearchCounts,
  ): Promise<void> {
    if (this._countCache === null) {
      return;
    }

    await this._countCache.cache.write(key, value, this._countCache.ttlSeconds);
  }

  /**
   * El desplazamiento que viaja al puerto: el pedido, o cero si hay cursor (S4).
   *
   * Un cursor y un desplazamiento juntos se contradicen —el cursor ya es la
   * posición—, así que el motor lo rechaza en vez de ignorar uno de los dos: un
   * recorte silencioso es justo lo que la página nunca hace.
   */
  private offsetOf(offset: number, cursor: ArticleCursor | null): number {
    if (cursor === null) {
      return offset;
    }

    if (offset !== 0) {
      throw new InvalidPageError(
        `el desplazamiento ${offset} no se combina con un cursor: el cursor ya es la posición`,
      );
    }

    return 0;
  }

  /**
   * El cursor pedido, ya decodificado y del tipo que corresponde a la búsqueda (S4).
   *
   * Un cursor de otra búsqueda es un error y no una página vacía: sin tokens el
   * cursor lleva `(nombre, id)` y con tokens lleva `(coincidencias, nombre, id)`, así
   * que devolverlo donde no va saltearía artículos en silencio (S11).
   */
  private cursorOf(
    text: string | undefined,
    tokens: readonly string[],
  ): ArticleCursor | null {
    if (text === undefined) {
      return null;
    }

    const cursor = decodeArticleCursor(text);

    if (cursor === null) {
      throw new InvalidCursorError(`"${text}" no se puede decodificar`);
    }

    const scored = cursor.matchScore !== null;

    if (scored === ordersByMatchScore(tokens)) {
      return cursor;
    }

    throw new InvalidCursorError(
      scored
        ? `"${text}" lleva coincidencias y la búsqueda no ordena por coincidencias`
        : `"${text}" no lleva coincidencias y la búsqueda ordena por coincidencias`,
    );
  }

  /**
   * Arma la ventana con lo que cada artículo declara sobre el equipo (S24).
   *
   * Una sola lectura del puerto de compatibilidad para toda la página: se pide
   * `findMatching` con el equipo y se reparte por artículo, en vez de una
   * lectura por artículo. Los enunciados que vuelven ya cubren el equipo; los
   * demás no dicen nada sobre el aparato que el llamador está mirando.
   */
  private async itemsWithCompatibilities(
    articles: readonly Article[],
    equipment: Equipment,
    values: readonly CompatibilityValue[],
  ): Promise<ArticleSearchItem[]> {
    const found = await this._compatibilityRepository.findMatching(values);
    const grouped = groupStatementsByArticle(found);
    const items: ArticleSearchItem[] = [];

    for (const article of articles) {
      const statements = grouped.get(article.id);
      const verdict =
        statements === undefined ? null : resolveVerdict(statements, equipment);

      // Sin enunciados que cubran el equipo no hay veredicto, y sin veredicto
      // no hay campo: el artículo simplemente no se pronuncia (S24).
      if (statements === undefined || verdict === null) {
        items.push({ article });
        continue;
      }

      items.push({ article, compatibilities: { verdict, statements } });
    }

    return items;
  }
}
