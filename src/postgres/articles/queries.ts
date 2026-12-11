import Article, {
  type ArticleAttributeValue,
} from "../../core/domain/article/article.js";
import {
  encodeArticleCursor,
  type ArticleCursor,
} from "../../core/domain/article/articleCursor.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../../core/domain/article/articleQuery.js";
import type { ArticleState } from "../../core/domain/article/articleRepository.js";
import type { ArticleVariantData } from "../../core/domain/article/articleVariant.js";
import Attribute from "../../core/domain/attribute/attribute.js";
import Category from "../../core/domain/category/category.js";
import {
  ordersByMatchScore,
  searchTokens,
} from "../../core/domain/shared/searchTokens.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import { inSnapshot, type SqlSession } from "../session.js";
import { groupRows, PostgresStoreInconsistentError } from "../shared/index.js";

/** La fila del artículo: sus datos fijos y la revisión guardada (S6). */
type ArticleRow = {
  id: string;
  name: string;
  category_id: string;
  revision: number;
  category_name: string;
};

/** Un valor de atributo guardado, con el artículo al que pertenece. */
type ValueRow = {
  article_id: string;
  attribute_id: string;
  value: string;
};

/** Una variante guardada, sin sus valores. */
type VariantRow = {
  id: string;
  article_id: string;
  name: string;
  sku: string;
};

/** Un valor de una variante. */
type VariantValueRow = {
  variant_id: string;
  attribute_id: string;
  value: string;
};

/** Una definición de atributo. */
type AttributeRow = {
  id: string;
  name: string;
  creates_variant: boolean;
};

/** El par `categoría → atributo` que la categoría declara, con su posición. */
type DeclaredRow = {
  category_id: string;
  attribute_id: string;
};

/** Una fila de la ventana: el id y lo que el cursor necesita de ella (S4). */
type WindowRow = {
  id: string;
  name_folded: string;
  match_score: number;
};

/** Los dos conteos de una búsqueda, en una sola pasada (S7). */
type CountRow = {
  total: number;
  catalog_total: number;
};

/** La ventana a ejecutar y los parámetros que numera, en orden. */
interface WindowQuery {
  readonly text: string;
  readonly params: readonly unknown[];
}

/**
 * El patrón de `LIKE` de un token: el token como substring literal (S2).
 *
 * Los comodines de `LIKE` se escapan: un texto "100%" busca el porcentaje, no
 * cualquier cosa, y así el adaptador coincide con el que busca en memoria, que usa
 * `includes`. La barra invertida se escapa primero porque es el carácter de escape.
 */
const likePatternOf = (token: string): string =>
  `%${token.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

/**
 * Lee los artículos guardados en PostgreSQL y los reconstruye enteros.
 *
 * Es la única forma de armar el agregado: el repositorio de escritura le delega
 * las lecturas y su búsqueda le pide los estados de su ventana. Así no hay dos
 * recorridos que puedan discrepar en cómo se juntan el artículo, su categoría,
 * los atributos declarados, sus valores y sus variantes (S17).
 *
 * El artículo no vive en una fila: leer la fila y después sus listas deja que una
 * escritura concurrente devuelva una revisión vieja con variantes nuevas. Por eso
 * toda lectura corre entera en una sola foto (S14). No hace falta tolerar una
 * categoría ausente: el esquema rechaza la baja que la dejaría así (S13), y la
 * comprobación de `rebuild` queda como red, no como sostén.
 *
 * Cada sentencia nombra el esquema de su dominio —el del artículo, el de la categoría o
 * el del atributo—, así que ninguna depende del `search_path` de la conexión.
 */
export default class PostgresArticleQueries {
  /** El esquema de los artículos, ya validado como identificador. */
  private readonly own: string;
  /** El esquema de las categorías: el artículo trae la suya y sus atributos declarados. */
  private readonly categories: string;
  /** El esquema de los atributos: el artículo trae sus definiciones. */
  private readonly attributes: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.articles);
    this.categories = assertSchemaName(schemas.categories);
    this.attributes = assertSchemaName(schemas.attributes);
  }

  async findById(id: string): Promise<Article | null> {
    return (await this.stateOf(id))?.article ?? null;
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return inSnapshot(this.session, async () => {
      const states = await this.statesOf([id]);

      return states.get(id) ?? null;
    });
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return inSnapshot(this.session, async () => {
      const { rows } = await this.session.query<{ article_id: string }>(
        `select article_id from ${this.own}.article_variants where sku = $1`,
        [sku],
      );
      const owner = rows[0];

      if (owner === undefined) {
        return null;
      }

      // El dueño y el artículo se leen en la misma foto: si el sku se movió en el
      // medio, la lectura no inventa un artículo que ya no lo tiene.
      const states = await this.statesOf([owner.article_id]);

      return states.get(owner.article_id)?.article ?? null;
    });
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    const tokens = searchTokens(filter.text);
    const counts = filter.counts ?? "exact";
    // Con un solo token el score no discrimina: se ordena por nombre (S3, enmendada).
    const scoreOrder = ordersByMatchScore(tokens);

    return inSnapshot(this.session, async () => {
      // En serie: la conexión de la foto corre una consulta por vez.
      const window = this.windowOf(tokens, filter);
      const page = await this.session.query<WindowRow>(window.text, [
        ...window.params,
      ]);
      // Se pidió una fila de más: si vino, hay página siguiente (S5).
      const delivered = page.rows.slice(0, filter.limit);
      const last = delivered[delivered.length - 1];
      // Los estados salen de la misma foto que la ventana.
      const states = await this.statesOf(delivered.map((row) => row.id));
      const counted = counts === "exact" ? await this.countOf(tokens) : null;

      return {
        // La ventana conserva el orden de la consulta, no el del mapa.
        items: delivered.flatMap((row) => {
          const state = states.get(row.id);

          return state === undefined ? [] : [state.article];
        }),
        // Total del filtro completo, no el de la ventana devuelta.
        ...(counted === null
          ? {}
          : { total: counted.total, catalogTotal: counted.catalog_total }),
        // La última página no emite cursor: no hay nada después (S5).
        nextCursor:
          page.rows.length > filter.limit && last !== undefined
            ? encodeArticleCursor({
                // El score es parte de la posición sólo cuando ordena (S4).
                matchScore: scoreOrder ? last.match_score : null,
                nameFolded: last.name_folded,
                id: last.id,
              })
            : null,
      };
    });
  }

  /**
   * El SQL de la ventana: tokens, orden por coincidencias y cursor keyset (S2-S5).
   *
   * Los patrones de `LIKE` ocupan los primeros parámetros; después van los del cursor
   * y al final el límite —y el desplazamiento, cuando no hay cursor—. La comparación
   * keyset lleva `collate "C"` en los parámetros porque es la colación del índice:
   * sin ella el planificador no lo usa como rango (S4, L7).
   */
  private windowOf(
    tokens: readonly string[],
    filter: ArticleFilter,
  ): WindowQuery {
    const patterns = tokens.map(likePatternOf);
    const scored = ordersByMatchScore(tokens);
    const params: unknown[] = [...patterns];
    const keyset =
      filter.cursor === undefined
        ? []
        : [this.keysetOf(filter.cursor, scored, params)];
    const limitAt = params.length + 1;
    const offsetAt = filter.cursor === undefined ? limitAt + 1 : null;

    params.push(filter.limit + 1);

    if (offsetAt !== null) {
      params.push(filter.offset);
    }

    const text = [
      `select id, name_folded, match_score`,
      `  from (${this.matchedOf(patterns)}) matched`,
      ...(keyset.length === 0 ? [] : [` where ${keyset[0]}`]),
      ` order by ${scored ? "match_score desc, " : ""}name_folded collate "C", id collate "C"`,
      ` limit $${limitAt}${offsetAt === null ? "" : ` offset $${offsetAt}`}`,
    ].join("\n");

    return { text, params };
  }

  /**
   * La subconsulta que filtra por tokens y calcula `match_score` (S2, S3).
   *
   * Sin tokens no hay subconsulta que valga: el score es cero y entran todos. Con
   * tokens, el `or` de los `LIKE` es la semántica de la búsqueda y el índice trigram
   * la acelera; el score cuenta cuántos de esos `or` coincidieron.
   */
  private matchedOf(patterns: readonly string[]): string {
    if (patterns.length === 0) {
      return `select id, name_folded, 0::int as match_score from ${this.own}.articles`;
    }

    const score = patterns
      .map((_, index) => `(name_folded like $${index + 1})::int`)
      .join(" + ");
    const any = patterns
      .map((_, index) => `name_folded like $${index + 1}`)
      .join(" or ");

    return [
      `select id, name_folded, (${score})::int as match_score from ${this.own}.articles`,
      `       where ${any}`,
    ].join("\n");
  }

  /**
   * La condición keyset de la posición del cursor (S4).
   *
   * Sin tokens la posición es `(name_folded, id)`, la comparación de fila de siempre.
   * Con tokens el orden arranca por `match_score` descendente, así que la comparación
   * de fila sola no alcanza: el keyset es "menos coincidencias, o las mismas y después
   * en el nombre y el id". Un cursor que no corresponde a la búsqueda no llega acá: lo
   * rechaza la aplicación (S11), y si llegara no devolvería filas.
   */
  private keysetOf(
    cursor: ArticleCursor,
    scored: boolean,
    params: unknown[],
  ): string {
    const scoreAt = scored ? params.length + 1 : null;
    const nameAt = params.length + (scored ? 2 : 1);
    const idAt = nameAt + 1;

    params.push(
      ...(scoreAt === null ? [] : [cursor.matchScore]),
      cursor.nameFolded,
      cursor.id,
    );

    const afterName = `(name_folded, id) > ($${nameAt} collate "C", $${idAt} collate "C")`;

    return scoreAt === null
      ? afterName
      : `(match_score < $${scoreAt} or (match_score = $${scoreAt} and ${afterName}))`;
  }

  /**
   * Los dos conteos en una sola pasada, sin la ventana (S7).
   *
   * Sin filtro los dos totales valen lo mismo; con filtro, el del catálogo es el total
   * de la misma pasada. Esta consulta es justo la que `counts: "none"` evita.
   */
  private async countOf(tokens: readonly string[]): Promise<CountRow> {
    const patterns = tokens.map(likePatternOf);
    const any = patterns
      .map((_, index) => `name_folded like $${index + 1}`)
      .join(" or ");

    const { rows } = await this.session.query<CountRow>(
      `select count(*)::int as catalog_total,${
        patterns.length === 0
          ? " count(*)::int as total"
          : ` count(*) filter (where ${any})::int as total`
      }
         from ${this.own}.articles`,
      patterns,
    );

    return rows[0] ?? { total: 0, catalog_total: 0 };
  }

  /**
   * Arma los artículos pedidos con todo lo que necesitan para construirse: la
   * categoría, sus atributos declarados, los valores y las variantes.
   *
   * Consulta la sesión y no el pool porque tiene que correr dentro de la foto que
   * abrió quien llama: la búsqueda lo usa para la ventana que acaba de leer.
   *
   * Son consultas por lote para toda la ventana, no por artículo: la búsqueda no
   * paga una consulta por cada resultado.
   */
  async statesOf(ids: readonly string[]): Promise<Map<string, ArticleState>> {
    const states = new Map<string, ArticleState>();

    if (ids.length === 0) {
      return states;
    }

    const { rows } = await this.session.query<ArticleRow>(
      `select a.id, a.name, a.category_id, a.revision, c.name as category_name
         from ${this.own}.articles a
         join ${this.categories}.categories c on c.id = a.category_id
        where a.id = any($1::text[])`,
      [ids],
    );

    if (rows.length === 0) {
      return states;
    }

    const articles = await this.rebuild(rows);

    for (const row of rows) {
      const article = articles.get(row.id);

      if (article !== undefined) {
        states.set(row.id, { article, revision: row.revision });
      }
    }

    return states;
  }

  /** Reconstruye los agregados de esas filas con sus listas ordenadas. */
  private async rebuild(
    rows: readonly ArticleRow[],
  ): Promise<Map<string, Article>> {
    const articleIds = rows.map((row) => row.id);
    const categoryIds = [...new Set(rows.map((row) => row.category_id))];

    // En serie: la conexión de la foto corre una consulta por vez.
    const declared = await this.declaredAttributes(categoryIds);
    const values = await this.valuesOf(articleIds);
    const variants = await this.variantsOf(articleIds);
    const attributes = await this.attributesOf(declared);
    const articleOf = new Map<string, Article>();

    for (const row of rows) {
      const categoryAttributeIds = declared.get(row.category_id) ?? [];
      const definitions = categoryAttributeIds.flatMap((attributeId) => {
        const attribute = attributes.get(attributeId);

        return attribute === undefined ? [] : [attribute];
      });

      if (definitions.length !== categoryAttributeIds.length) {
        throw new PostgresStoreInconsistentError(
          `el artículo ${row.id} declara atributos que no están guardados: el esquema quedó inconsistente`,
        );
      }

      articleOf.set(
        row.id,
        new Article({
          id: row.id,
          name: row.name,
          category: new Category(
            row.category_id,
            row.category_name,
            categoryAttributeIds,
          ),
          attributes: definitions,
          values: values.get(row.id) ?? [],
          variants: variants.get(row.id) ?? [],
        }),
      );
    }

    return articleOf;
  }

  /** Los atributos que declara cada categoría, en orden. */
  private async declaredAttributes(
    categoryIds: readonly string[],
  ): Promise<Map<string, readonly string[]>> {
    const { rows } = await this.session.query<DeclaredRow>(
      `select category_id, attribute_id from ${this.categories}.category_attributes
        where category_id = any($1::text[])
        order by category_id, position`,
      [categoryIds],
    );

    return groupRows(
      rows,
      (row) => row.category_id,
      (row) => row.attribute_id,
    );
  }

  /** Las definiciones de esos atributos, por id. */
  private async attributesOf(
    declared: Map<string, readonly string[]>,
  ): Promise<Map<string, Attribute>> {
    const ids = [...new Set([...declared.values()].flat())];

    if (ids.length === 0) {
      return new Map();
    }

    const { rows } = await this.session.query<AttributeRow>(
      `select id, name, creates_variant from ${this.attributes}.attributes where id = any($1::text[])`,
      [ids],
    );

    return new Map(
      rows.map((row) => [
        row.id,
        new Attribute(row.id, row.name, row.creates_variant),
      ]),
    );
  }

  /** Los valores fijos de esos artículos, en orden. */
  private async valuesOf(
    articleIds: readonly string[],
  ): Promise<Map<string, readonly ArticleAttributeValue[]>> {
    const { rows } = await this.session.query<ValueRow>(
      `select article_id, attribute_id, value from ${this.own}.article_values
        where article_id = any($1::text[])
        order by article_id, position`,
      [articleIds],
    );

    return groupRows(
      rows,
      (row) => row.article_id,
      (row) => ({ attributeId: row.attribute_id, value: row.value }),
    );
  }

  /** Las variantes de esos artículos con sus valores, en orden. */
  private async variantsOf(
    articleIds: readonly string[],
  ): Promise<Map<string, readonly ArticleVariantData[]>> {
    const { rows } = await this.session.query<VariantRow>(
      `select id, article_id, name, sku from ${this.own}.article_variants
        where article_id = any($1::text[])
        order by article_id, position`,
      [articleIds],
    );

    if (rows.length === 0) {
      return new Map();
    }

    const valuesOf = await this.variantValuesOf(rows.map((row) => row.id));

    return groupRows(
      rows,
      (row) => row.article_id,
      (row) => ({
        id: row.id,
        name: row.name,
        sku: row.sku,
        attributes: valuesOf.get(row.id) ?? [],
      }),
    );
  }

  /** Los valores de esas variantes, en orden. */
  private async variantValuesOf(
    variantIds: readonly string[],
  ): Promise<Map<string, readonly ArticleAttributeValue[]>> {
    const { rows } = await this.session.query<VariantValueRow>(
      `select variant_id, attribute_id, value from ${this.own}.article_variant_values
        where variant_id = any($1::text[])
        order by variant_id, position`,
      [variantIds],
    );

    return groupRows(
      rows,
      (row) => row.variant_id,
      (row) => ({ attributeId: row.attribute_id, value: row.value }),
    );
  }
}
