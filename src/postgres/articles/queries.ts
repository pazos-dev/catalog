import type { Pool, PoolClient } from "pg";

import Article, {
  type ArticleAttributeValue,
} from "../../core/domain/article/article.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../../core/domain/article/articleQuery.js";
import type { ArticleState } from "../../core/domain/article/articleRepository.js";
import type { ArticleVariantData } from "../../core/domain/article/articleVariant.js";
import Attribute from "../../core/domain/attribute/attribute.js";
import Category from "../../core/domain/category/category.js";
import { foldText } from "../../core/domain/shared/foldText.js";
import {
  groupRows,
  PostgresStoreInconsistentError,
  withinSnapshot,
} from "../shared/index.js";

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
 */
export default class PostgresArticleQueries {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Article | null> {
    return (await this.stateOf(id))?.article ?? null;
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return withinSnapshot(this.pool, async (client) => {
      const states = await this.statesOf(client, [id]);

      return states.get(id) ?? null;
    });
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return withinSnapshot(this.pool, async (client) => {
      const { rows } = await client.query<{ article_id: string }>(
        "select article_id from article_variants where sku = $1",
        [sku],
      );
      const owner = rows[0];

      if (owner === undefined) {
        return null;
      }

      // El dueño y el artículo se leen en la misma foto: si el sku se movió en el
      // medio, la lectura no inventa un artículo que ya no lo tiene.
      const states = await this.statesOf(client, [owner.article_id]);

      return states.get(owner.article_id)?.article ?? null;
    });
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    // `null` desactiva el filtro: una sola consulta sirve para los dos casos.
    const folded = filter.text === undefined ? null : foldText(filter.text);
    const where = "($1::text is null or strpos(name_folded, $1) > 0)";

    return withinSnapshot(this.pool, async (client) => {
      // En serie: la conexión de la foto corre una consulta por vez.
      const page = await client.query<{ id: string }>(
        `select id from articles
          where ${where}
          order by name_folded collate "C", id collate "C"
          limit $2 offset $3`,
        [folded, filter.limit, filter.offset],
      );
      // Un solo recorrido da los dos conteos: sin filtro valen lo mismo, y con
      // filtro el del catálogo es el total de la misma pasada.
      const count = await client.query<{
        total: number;
        catalog_total: number;
      }>(
        `select count(*)::int as catalog_total,
                count(*) filter (where ${where})::int as total
           from articles`,
        [folded],
      );

      // Los estados salen de la misma foto que la ventana.
      const states = await this.statesOf(
        client,
        page.rows.map((row) => row.id),
      );

      return {
        // La ventana conserva el orden de la consulta, no el del mapa.
        items: page.rows.flatMap((row) => {
          const state = states.get(row.id);

          return state === undefined ? [] : [state.article];
        }),
        // Total del filtro completo, no el de la ventana devuelta.
        total: count.rows[0]?.total ?? 0,
        // Sin filtro: cuántos artículos hay en el catálogo.
        catalogTotal: count.rows[0]?.catalog_total ?? 0,
      };
    });
  }

  /**
   * Arma los artículos pedidos con todo lo que necesitan para construirse: la
   * categoría, sus atributos declarados, los valores y las variantes.
   *
   * Recibe la conexión y no el pool porque tiene que correr dentro de la foto que
   * abrió quien llama: la búsqueda lo usa para la ventana que acaba de leer.
   *
   * Son consultas por lote para toda la ventana, no por artículo: la búsqueda no
   * paga una consulta por cada resultado.
   */
  async statesOf(
    client: PoolClient,
    ids: readonly string[],
  ): Promise<Map<string, ArticleState>> {
    const states = new Map<string, ArticleState>();

    if (ids.length === 0) {
      return states;
    }

    const { rows } = await client.query<ArticleRow>(
      `select a.id, a.name, a.category_id, a.revision, c.name as category_name
         from articles a
         join categories c on c.id = a.category_id
        where a.id = any($1::text[])`,
      [ids],
    );

    if (rows.length === 0) {
      return states;
    }

    const articles = await this.rebuild(client, rows);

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
    client: PoolClient,
    rows: readonly ArticleRow[],
  ): Promise<Map<string, Article>> {
    const articleIds = rows.map((row) => row.id);
    const categoryIds = [...new Set(rows.map((row) => row.category_id))];

    // En serie: la conexión de la foto corre una consulta por vez.
    const declared = await this.declaredAttributes(client, categoryIds);
    const values = await this.valuesOf(client, articleIds);
    const variants = await this.variantsOf(client, articleIds);
    const attributes = await this.attributesOf(client, declared);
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
    client: PoolClient,
    categoryIds: readonly string[],
  ): Promise<Map<string, readonly string[]>> {
    const { rows } = await client.query<DeclaredRow>(
      `select category_id, attribute_id from category_attributes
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
    client: PoolClient,
    declared: Map<string, readonly string[]>,
  ): Promise<Map<string, Attribute>> {
    const ids = [...new Set([...declared.values()].flat())];

    if (ids.length === 0) {
      return new Map();
    }

    const { rows } = await client.query<AttributeRow>(
      "select id, name, creates_variant from attributes where id = any($1::text[])",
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
    client: PoolClient,
    articleIds: readonly string[],
  ): Promise<Map<string, readonly ArticleAttributeValue[]>> {
    const { rows } = await client.query<ValueRow>(
      `select article_id, attribute_id, value from article_values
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
    client: PoolClient,
    articleIds: readonly string[],
  ): Promise<Map<string, readonly ArticleVariantData[]>> {
    const { rows } = await client.query<VariantRow>(
      `select id, article_id, name, sku from article_variants
        where article_id = any($1::text[])
        order by article_id, position`,
      [articleIds],
    );

    if (rows.length === 0) {
      return new Map();
    }

    const valuesOf = await this.variantValuesOf(
      client,
      rows.map((row) => row.id),
    );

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
    client: PoolClient,
    variantIds: readonly string[],
  ): Promise<Map<string, readonly ArticleAttributeValue[]>> {
    const { rows } = await client.query<VariantValueRow>(
      `select variant_id, attribute_id, value from article_variant_values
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
