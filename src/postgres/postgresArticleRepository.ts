import type { Pool, PoolClient } from "pg";

import {
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  ArticleStaleError,
} from "../core/application/article/articleErrors.js";
import Article, {
  type ArticleAttributeValue,
} from "../core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../core/domain/article/articleErrors.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../core/domain/article/articleQuery.js";
import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type { ArticleState } from "../core/domain/article/articleRepository.js";
import type { ArticleVariantData } from "../core/domain/article/articleVariant.js";
import Attribute from "../core/domain/attribute/attribute.js";
import Category from "../core/domain/category/category.js";
import { foldText } from "../core/domain/shared/foldText.js";
import foreignKeyViolation from "./foreignKeyViolation.js";
import uniqueViolation from "./uniqueViolation.js";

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

/** La primera revisión de un artículo: la del alta (S6). */
const FIRST_REVISION = 1;

/**
 * Guarda los artículos en PostgreSQL.
 *
 * La revisión es una columna y el chequeo no se hace leyendo y después
 * escribiendo: es un `update ... where id = $1 and revision = $2`, una sola
 * sentencia. Eso es lo que hace que dos escritores no se pisen (S6); separarlo en
 * dos pasos rompería la garantía aunque los tests en memoria siguieran verdes.
 *
 * Todo lo que escribe corre en una transacción: si el sku falla después del
 * compare-and-swap, el `rollback` revierte también la revisión (S10).
 *
 * La lectura arma cada artículo con su categoría, los atributos que ésta declara y
 * sus variantes, y lo hace con las tablas: no hace falta que el adaptador tolere
 * una categoría ausente, porque el esquema rechaza la baja que la dejaría así
 * (S13). La comprobación defensiva de `rebuild` queda como red, no como sostén.
 */
export default class PostgresArticleRepository implements ArticleRepository {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Article | null> {
    return (await this.stateOf(id))?.article ?? null;
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return this.withinSnapshot(async (client) => {
      const states = await this.loadStates(client, [id]);

      return states.get(id) ?? null;
    });
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return this.withinSnapshot(async (client) => {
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
      const states = await this.loadStates(client, [owner.article_id]);

      return states.get(owner.article_id)?.article ?? null;
    });
  }

  async insert(article: Article): Promise<void> {
    await this.inTransaction(async (client) => {
      const taken = await client.query("select 1 from articles where id = $1", [
        article.id,
      ]);

      if (taken.rowCount !== null && taken.rowCount > 0) {
        throw new ArticleAlreadyExistsError(article.id);
      }

      await this.ensureSkusAreFree(client, article, []);

      await client.query(
        `insert into articles (id, name, name_folded, category_id, revision)
         values ($1, $2, $3, $4, $5)`,
        [
          article.id,
          article.name,
          foldText(article.name),
          article.categoryId,
          FIRST_REVISION,
        ],
      );

      await this.writeValues(client, article.id, article.attributes);
      await this.writeVariants(client, article.id, article.variants);
    }, article);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    await this.inTransaction(async (client) => {
      // El compare-and-swap: si la revisión cambió desde la lectura, no toca nada.
      const written = await client.query(
        `update articles
            set name = $3,
                name_folded = $4,
                category_id = $5,
                revision = revision + 1
          where id = $1 and revision = $2`,
        [
          article.id,
          expectedRevision,
          article.name,
          foldText(article.name),
          article.categoryId,
        ],
      );

      if (written.rowCount === 0) {
        throw await this.rejectionOf(client, article.id, expectedRevision);
      }

      // El sku se juzga después de la revisión y sin contar los del propio
      // artículo, que se están reemplazando (S6). Si falla, revierte la revisión.
      await this.ensureSkusAreFree(
        client,
        article,
        await this.variantIdsOf(client, article.id),
      );

      // Las listas se reemplazan enteras: el orden lo declara el artículo.
      await client.query("delete from article_variants where article_id = $1", [
        article.id,
      ]);
      await this.writeValues(client, article.id, article.attributes);
      await this.writeVariants(client, article.id, article.variants);
    }, article);
  }

  async remove(id: string): Promise<void> {
    await this.pool.query("delete from articles where id = $1", [id]);
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    // `null` desactiva el filtro: una sola consulta sirve para los dos casos.
    const folded = filter.text === undefined ? null : foldText(filter.text);
    const where = "($1::text is null or strpos(name_folded, $1) > 0)";

    return this.withinSnapshot(async (client) => {
      // En serie: la conexión de la foto corre una consulta por vez.
      const page = await client.query<{ id: string }>(
        `select id from articles
          where ${where}
          order by name_folded collate "C", id collate "C"
          limit $2 offset $3`,
        [folded, filter.limit, filter.offset],
      );
      const count = await client.query<{ total: number }>(
        `select count(*)::int as total from articles where ${where}`,
        [folded],
      );
      const catalogCount = await client.query<{ total: number }>(
        "select count(*)::int as total from articles",
      );

      const states = await this.loadStates(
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
        catalogTotal: catalogCount.rows[0]?.total ?? 0,
      };
    });
  }

  /**
   * Corre una lectura entera en una sola foto (S13).
   *
   * Un artículo no vive en una fila: la cabecera, los valores, las variantes y los
   * valores de cada variante son consultas distintas. Leerlas sueltas deja que una
   * escritura concurrente meta una revisión vieja con listas nuevas —un estado que
   * nunca existió—, así que la lectura va en una transacción repetible de sólo
   * lectura: todas las consultas ven el mismo instante.
   */
  private async withinSnapshot<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();

    try {
      await client.query(
        "begin transaction isolation level repeatable read read only",
      );
      const result = await work(client);
      await client.query("commit");

      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Distingue los dos rechazos del compare-and-swap (S6).
   *
   * Sin artículo no hay revisión que juzgar; con artículo, la revisión guardada no
   * es la esperada y algo cambió desde la lectura.
   */
  private async rejectionOf(
    client: PoolClient,
    id: string,
    expectedRevision: number,
  ): Promise<Error> {
    const { rows } = await client.query<{ revision: number }>(
      "select revision from articles where id = $1",
      [id],
    );

    if (rows[0] === undefined) {
      return new ArticleNotFoundError(id);
    }

    return new ArticleStaleError(id, expectedRevision);
  }

  /** Los ids de las variantes que el artículo tiene guardadas ahora mismo. */
  private async variantIdsOf(
    client: PoolClient,
    articleId: string,
  ): Promise<readonly string[]> {
    const { rows } = await client.query<{ id: string }>(
      "select id from article_variants where article_id = $1",
      [articleId],
    );

    return rows.map((row) => row.id);
  }

  /**
   * El sku es único en todo el catálogo: el de otro artículo es un rechazo (S9).
   *
   * Se comprueba antes de escribir para respetar el orden de los rechazos; la
   * restricción única sigue estando detrás por si dos escritores empatan.
   */
  private async ensureSkusAreFree(
    client: PoolClient,
    article: Article,
    ownVariantIds: readonly string[],
  ): Promise<void> {
    const skus = article.variants.map((variant) => variant.sku);
    const { rows } = await client.query<{ sku: string }>(
      `select sku from article_variants
        where sku = any($1::text[])
          and not (id = any($2::text[]))`,
      [skus, ownVariantIds],
    );
    const taken = rows[0];

    if (taken !== undefined) {
      throw new SkuAlreadyExistsError(taken.sku);
    }
  }

  /** Guarda los valores fijos del artículo, en su orden. */
  private async writeValues(
    client: PoolClient,
    articleId: string,
    values: readonly ArticleAttributeValue[],
  ): Promise<void> {
    await client.query("delete from article_values where article_id = $1", [
      articleId,
    ]);

    if (values.length === 0) {
      return;
    }

    await client.query(
      `insert into article_values (article_id, position, attribute_id, value)
       select $1, (position - 1)::int, attribute_id, value
         from unnest($2::text[], $3::text[]) with ordinality
           as declared (attribute_id, value, position)`,
      [
        articleId,
        values.map((value) => value.attributeId),
        values.map((value) => value.value),
      ],
    );
  }

  /**
   * Guarda las variantes con sus valores, en su orden.
   *
   * Los valores de todas las variantes van en una sola sentencia: la posición es
   * la de cada variante, no la de la lista completa.
   */
  private async writeVariants(
    client: PoolClient,
    articleId: string,
    variants: readonly ArticleVariantData[],
  ): Promise<void> {
    if (variants.length === 0) {
      return;
    }

    await client.query(
      `insert into article_variants (article_id, position, id, name, sku)
       select $1, (position - 1)::int, id, name, sku
         from unnest($2::text[], $3::text[], $4::text[]) with ordinality
           as declared (id, name, sku, position)`,
      [
        articleId,
        variants.map((variant) => variant.id),
        variants.map((variant) => variant.name),
        variants.map((variant) => variant.sku),
      ],
    );

    await client.query(
      `insert into article_variant_values (variant_id, position, attribute_id, value)
       select variant_id, slot, attribute_id, value
         from unnest($1::text[], $2::int[], $3::text[], $4::text[])
           as declared (variant_id, slot, attribute_id, value)`,
      [
        variants.flatMap((variant) => variant.attributes.map(() => variant.id)),
        variants.flatMap((variant) =>
          variant.attributes.map((_, slot) => slot),
        ),
        variants.flatMap((variant) =>
          variant.attributes.map((value) => value.attributeId),
        ),
        variants.flatMap((variant) =>
          variant.attributes.map((value) => value.value),
        ),
      ],
    );
  }

  /** Corre la escritura en una transacción y traduce la violación de restricción. */
  private async inTransaction(
    work: (client: PoolClient) => Promise<void>,
    article: Article,
  ): Promise<void> {
    const client = await this.pool.connect();

    try {
      await client.query("begin");
      await work(client);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw await this.translate(error, client, article);
    } finally {
      client.release();
    }
  }

  /**
   * Nombra el rechazo que dejó una violación de restricción.
   *
   * Es la carrera que ganó después del chequeo: la restricción rechazó, así que no
   * quedó nada escrito y sólo falta decir cuál de los rechazos del puerto es. Un id
   * de variante repetido no es un rechazo del catálogo, es una falla del almacén
   * (S9), así que se deja pasar como error técnico. La categoría sí es una
   * referencia del esquema: si no está guardada, el alta (o la actualización) no
   * puede quedar hecha y el rechazo nombra cuál falta (S13).
   */
  private async translate(
    error: unknown,
    client: PoolClient,
    article: Article,
  ): Promise<unknown> {
    if (foreignKeyViolation(error)) {
      return new Error(
        `la categoría ${article.categoryId} no está guardada: el artículo ${article.id} no se puede guardar sin ella`,
      );
    }

    const violation = uniqueViolation(error);

    if (violation === null) {
      return error;
    }

    if (violation.constraint === "articles_pkey") {
      return new ArticleAlreadyExistsError(article.id);
    }

    if (violation.constraint === "article_variants_sku_key") {
      const skus = article.variants.map((variant) => variant.sku);
      const { rows } = await client.query<{ sku: string }>(
        "select sku from article_variants where sku = any($1::text[])",
        [skus],
      );

      return new SkuAlreadyExistsError(rows[0]?.sku ?? skus[0] ?? "");
    }

    return error;
  }

  /**
   * Arma los artículos pedidos con todo lo que necesitan para construirse: la
   * categoría, sus atributos declarados, los valores y las variantes.
   *
   * Son consultas por lote para toda la ventana, no por artículo: la búsqueda no
   * paga una consulta por cada resultado.
   */
  private async loadStates(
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
    const [declared, values, variants] = await Promise.all([
      this.declaredAttributes(client, categoryIds),
      this.valuesOf(client, articleIds),
      this.variantsOf(client, articleIds),
    ]);
    const attributes = await this.attributesOf(client, declared);
    const articleOf = new Map<string, Article>();

    for (const row of rows) {
      const categoryAttributeIds = declared.get(row.category_id) ?? [];
      const definitions = categoryAttributeIds.flatMap((attributeId) => {
        const attribute = attributes.get(attributeId);

        return attribute === undefined ? [] : [attribute];
      });

      if (definitions.length !== categoryAttributeIds.length) {
        throw new Error(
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
    const byCategory = new Map<string, string[]>();

    for (const row of rows) {
      const ids = byCategory.get(row.category_id);

      if (ids === undefined) {
        byCategory.set(row.category_id, [row.attribute_id]);
        continue;
      }

      ids.push(row.attribute_id);
    }

    return byCategory;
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
    const byArticle = new Map<string, ArticleAttributeValue[]>();

    for (const row of rows) {
      byArticle.set(row.article_id, [
        ...(byArticle.get(row.article_id) ?? []),
        { attributeId: row.attribute_id, value: row.value },
      ]);
    }

    return byArticle;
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
    const byArticle = new Map<string, ArticleVariantData[]>();

    for (const row of rows) {
      byArticle.set(row.article_id, [
        ...(byArticle.get(row.article_id) ?? []),
        {
          id: row.id,
          name: row.name,
          sku: row.sku,
          attributes: valuesOf.get(row.id) ?? [],
        },
      ]);
    }

    return byArticle;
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
    const byVariant = new Map<string, ArticleAttributeValue[]>();

    for (const row of rows) {
      byVariant.set(row.variant_id, [
        ...(byVariant.get(row.variant_id) ?? []),
        { attributeId: row.attribute_id, value: row.value },
      ]);
    }

    return byVariant;
  }
}
