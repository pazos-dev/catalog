import type Article from "../../domain/article/article.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import type Compatibility from "../../domain/compatibility/compatibility.js";
import { type CompatibilityValue } from "../../domain/compatibility/compatibility.js";
import Equipment from "../../domain/compatibility/compatibilityEquipment.js";
import type CompatibilityRepository from "../../domain/compatibility/compatibilityRepository.js";
import {
  resolveVerdict,
  type CompatibilityVerdict,
} from "../../domain/compatibility/compatibilityVerdict.js";
import { resolvePage } from "../shared/searchPage.js";

/** Página pedida por el llamador: las dos partes son opcionales. */
export interface CompatibilitySearchPage {
  readonly offset?: number;
  readonly limit?: number;
}

/** Pedido de lectura: el equipo que se consulta y la ventana que se quiere. */
export interface CompatibilitySearchInput {
  readonly values: readonly CompatibilityValue[];
  readonly page?: CompatibilitySearchPage;
}

/** Un artículo que se pronuncia sobre el equipo, con lo que dice. */
export interface CompatibilityItem {
  readonly article: Article;
  readonly verdict: CompatibilityVerdict;
}

/** Lectura resuelta: la ventana devuelta y el total del mismo filtro. */
export interface CompatibilitySearchResult {
  readonly items: readonly CompatibilityItem[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/** Entrada de la ventana: el id del artículo y el veredicto ya resuelto. */
type VerdictEntry = readonly [articleId: string, verdict: CompatibilityVerdict];

/** Agrupa los enunciados que devolvió el puerto por el artículo que los declara. */
const groupByArticle = (
  statements: readonly Compatibility[],
): Map<string, Compatibility[]> => {
  const grouped = new Map<string, Compatibility[]>();

  for (const statement of statements) {
    const group = grouped.get(statement.articleId);

    if (group === undefined) {
      grouped.set(statement.articleId, [statement]);
      continue;
    }

    group.push(statement);
  }

  return grouped;
};

/**
 * Resuelve el veredicto de cada artículo que declaró sobre el equipo (S8).
 *
 * Los enunciados que llegan ya cubren el equipo: acá solo se desempata entre
 * ellos. El artículo que no se pronuncia queda fuera del mapa, no es un
 * veredicto más (S9).
 */
const verdictsOf = (
  statements: readonly Compatibility[],
  equipment: Equipment,
): Map<string, CompatibilityVerdict> => {
  const verdicts = new Map<string, CompatibilityVerdict>();

  for (const [articleId, group] of groupByArticle(statements)) {
    const verdict = resolveVerdict(group, equipment);

    if (verdict !== null) {
      verdicts.set(articleId, verdict);
    }
  }

  return verdicts;
};

/**
 * Orden por id, no por nombre: ordenar por nombre pediría una lectura por
 * candidato. Es un orden estable, así que dos páginas no repiten ni saltean.
 */
const byArticleId = (left: VerdictEntry, right: VerdictEntry): number => {
  if (left[0] === right[0]) {
    return 0;
  }

  return left[0] < right[0] ? -1 : 1;
};

/**
 * Consultas de compatibilidad: solo lectura, sin mutar nada.
 *
 * Devuelve los artículos que declararon algún enunciado, con el veredicto que
 * el motor resolvió para el equipo consultado. Filtra y pagina acá y no en el
 * puerto porque el veredicto es política del dominio: el adaptador no sabe
 * cuántos artículos quedan con veredicto ni en qué orden paginarlos. Devuelve
 * entidades `Article`, sin DTO ni mapper.
 */
export default class CompatibilityQueries {
  private readonly _compatibilityRepository: CompatibilityRepository;
  private readonly _articleRepository: ArticleRepository;

  constructor(
    compatibilityRepository: CompatibilityRepository,
    articleRepository: ArticleRepository,
  ) {
    this._compatibilityRepository = compatibilityRepository;
    this._articleRepository = articleRepository;
  }

  async search(
    input: CompatibilitySearchInput,
  ): Promise<CompatibilitySearchResult> {
    // Equipo y página se resuelven antes de leer: una entrada inválida no llega
    // al puerto, ni siquiera para contar.
    const equipment = Equipment.from(input.values);
    const page = resolvePage(input.page);

    const found = await this._compatibilityRepository.findMatching(
      input.values,
    );
    const verdicts = verdictsOf(found, equipment);

    // La ventana se corta acá: el puerto devuelve los enunciados que cubren el
    // equipo, no la página, y el veredicto puede dejar menos artículos.
    const window = [...verdicts.entries()]
      .sort(byArticleId)
      .slice(page.offset, page.offset + page.limit);

    return {
      items: await this.itemsOf(window),
      // Total del filtro completo, no el de la ventana devuelta.
      total: verdicts.size,
      offset: page.offset,
      limit: page.limit,
    };
  }

  /** Los enunciados que declaró el artículo, sin resolver veredicto (S10). */
  async ofArticle(articleId: string): Promise<readonly Compatibility[]> {
    return this._compatibilityRepository.findByArticleId(articleId);
  }

  /**
   * Trae los artículos de la ventana y arma los ítems.
   *
   * Una sola lectura por artículo de la ventana, nunca una por candidato. Un
   * enunciado huérfano —el artículo se borró sin limpiar lo suyo— se saltea:
   * la consulta no inventa un artículo que ya no está (S11).
   */
  private async itemsOf(
    window: readonly VerdictEntry[],
  ): Promise<CompatibilityItem[]> {
    const items: CompatibilityItem[] = [];

    for (const [articleId, verdict] of window) {
      const article = await this._articleRepository.findById(articleId);

      if (article !== null) {
        items.push({ article, verdict });
      }
    }

    return items;
  }
}
