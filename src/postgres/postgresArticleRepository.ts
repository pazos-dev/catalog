import type { Pool, PoolClient } from "pg";

// Decisión del dueño (B, S22): el adaptador importa los tres errores de id de la
// capa de aplicación para poder lanzarlos. Es la misma dependencia aceptada en
// `inMemoryArticleRepository.ts`: mover las clases rompería la jerarquía pública.
import {
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  ArticleStaleError,
} from "../core/application/article/articleErrors.js";
import type Article from "../core/domain/article/article.js";
import type { ArticleAttributeValue } from "../core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../core/domain/article/articleErrors.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../core/domain/article/articleQuery.js";
import type ArticleRepository from "../core/domain/article/articleRepository.js";
import type { ArticleState } from "../core/domain/article/articleRepository.js";
import type { ArticleVariantData } from "../core/domain/article/articleVariant.js";
import { foldText } from "../core/domain/shared/foldText.js";
import foreignKeyViolation from "./foreignKeyViolation.js";
import PostgresArticleReader from "./postgresArticleReader.js";
import { PostgresConstraintError } from "./postgresErrors.js";
import uniqueViolation from "./uniqueViolation.js";
import withinSnapshot from "./withinSnapshot.js";
import withinTransaction from "./withinTransaction.js";

/** La primera revisión de un artículo: la del alta (S6). */
const FIRST_REVISION = 1;

/**
 * Guarda los artículos en PostgreSQL: escritura, búsqueda y compare-and-swap.
 *
 * La revisión es una columna y el chequeo no se hace leyendo y después
 * escribiendo: es un `update ... where id = $1 and revision = $2`, una sola
 * sentencia. Eso es lo que hace que dos escritores no se pisen (S6); separarlo en
 * dos pasos rompería la garantía aunque los tests en memoria siguieran verdes.
 *
 * Todo lo que escribe corre en una transacción: si el sku falla después del
 * compare-and-swap, el `rollback` revierte también la revisión (S10).
 *
 * La reconstrucción del agregado vive en `PostgresArticleReader`, que es la única
 * forma de armarlo: las lecturas se le delegan y la búsqueda le pide los estados de
 * su ventana, para que no haya dos recorridos que puedan discrepar (S17).
 */
export default class PostgresArticleRepository implements ArticleRepository {
  private readonly reader: PostgresArticleReader;

  constructor(private readonly pool: Pool) {
    this.reader = new PostgresArticleReader(pool);
  }

  async findById(id: string): Promise<Article | null> {
    return this.reader.findById(id);
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return this.reader.stateOf(id);
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return this.reader.findByVariantSku(sku);
  }

  async insert(article: Article): Promise<void> {
    await withinTransaction(
      this.pool,
      async (client) => {
        const taken = await client.query(
          "select 1 from articles where id = $1",
          [article.id],
        );

        if ((taken.rowCount ?? 0) > 0) {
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
      },
      async (error, client) => this.translate(error, client, article),
    );
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    await withinTransaction(
      this.pool,
      async (client) => {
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

        if ((written.rowCount ?? 0) === 0) {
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
        await client.query(
          "delete from article_variants where article_id = $1",
          [article.id],
        );
        await this.clearValues(client, article.id);
        await this.writeValues(client, article.id, article.attributes);
        await this.writeVariants(client, article.id, article.variants);
      },
      async (error, client) => this.translate(error, client, article),
    );
  }

  async remove(id: string): Promise<void> {
    await this.pool.query("delete from articles where id = $1", [id]);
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

      // Los estados salen del lector, en la misma foto que la ventana.
      const states = await this.reader.statesOf(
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

  /** Vacía los valores fijos: son los del artículo que se está reemplazando. */
  private async clearValues(
    client: PoolClient,
    articleId: string,
  ): Promise<void> {
    await client.query("delete from article_values where article_id = $1", [
      articleId,
    ]);
  }

  /** Guarda los valores fijos del artículo, en su orden. */
  private async writeValues(
    client: PoolClient,
    articleId: string,
    values: readonly ArticleAttributeValue[],
  ): Promise<void> {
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

  /**
   * Nombra el rechazo que dejó una violación de restricción.
   *
   * Es la carrera que ganó después del chequeo: la restricción rechazó, así que no
   * quedó nada escrito y sólo falta decir cuál de los rechazos del puerto es. Un id
   * de variante repetido no es un rechazo del catálogo, es una falla del almacén
   * (S9), así que sale como error de infraestructura. La categoría sí es una
   * referencia del esquema: si no está guardada, el alta (o la actualización) no
   * puede quedar hecha y el rechazo nombra cuál falta (S13).
   *
   * Toda rama cierra en un error con clase y `code` —del puerto o de
   * infraestructura— y con el error del driver como causa (S18).
   */
  private async translate(
    error: unknown,
    client: PoolClient,
    article: Article,
  ): Promise<unknown> {
    if (foreignKeyViolation(error)) {
      return new PostgresConstraintError(
        `la categoría ${article.categoryId} no está guardada: el artículo ${article.id} no se puede guardar sin ella`,
        { cause: error },
      );
    }

    const violation = uniqueViolation(error);

    if (violation === null) {
      return error;
    }

    if (violation.constraint === "articles_pkey") {
      return new ArticleAlreadyExistsError(article.id, { cause: error });
    }

    if (violation.constraint === "article_variants_sku_key") {
      const skus = article.variants.map((variant) => variant.sku);
      const { rows } = await client.query<{ sku: string }>(
        "select sku from article_variants where sku = any($1::text[])",
        [skus],
      );

      return new SkuAlreadyExistsError(rows[0]?.sku ?? skus[0] ?? "", {
        cause: error,
      });
    }

    // Cualquier otra clave única —el id de variante es único en todo el catálogo—
    // es una falla del almacén, no un rechazo del puerto (S9, S18).
    return new PostgresConstraintError(
      `la restricción ${violation.constraint} rechazó el artículo ${article.id}: no es un rechazo del puerto`,
      { cause: error },
    );
  }
}
