import type { QueryResult, QueryResultRow } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import type { ArticlePage } from "../../src/core/domain/article/articleQuery.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import {
  Catalog,
  schemaNameOf,
  type SqlSession,
  type TransactionOptions,
} from "../../src/postgres/index.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

const brand = new Attribute("a-marca", "Marca");
const phones = new Category("cat-cel", "Celulares", ["a-marca"]);

/** Un artículo con el nombre pedido: la búsqueda sólo lee el nombre. */
const articleOf = (id: string, name: string): Article =>
  new Article({
    id,
    name,
    category: phones,
    attributes: [brand],
    values: [{ attributeId: "a-marca", value: "Apple" }],
    variants: [{ id: `v-${id}`, name, sku: `SKU-${id}`, attributes: [] }],
  });

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (page: ArticlePage): readonly string[] =>
  page.items.map((article) => article.id);

/**
 * Una sesión que recuerda el SQL que la atraviesa.
 *
 * Es la única forma de mirar lo que el adaptador le manda a la base: el texto de la
 * consulta y no su efecto, que ya cubre la suite de paridad (S4).
 */
class RecordingSession implements SqlSession {
  readonly statements: string[] = [];

  constructor(private readonly inner: SqlSession) {}

  async query<Row extends QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    this.statements.push(text);

    return this.inner.query<Row>(text, values);
  }

  transaction<T>(
    work: () => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T> {
    return this.inner.transaction(work, options);
  }
}

describe("Búsqueda de artículos: lo que sólo PostgreSQL muestra (S4, S9)", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("busqueda");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.attributes.save(brand);
    await harness.categories.save(phones);
  });

  /** Guarda los artículos en el orden en que se leen, no en el que se buscan. */
  const seed = async (
    seeds: readonly (readonly [string, string])[],
  ): Promise<void> => {
    for (const [id, name] of seeds) {
      await harness.articles.insert(articleOf(id, name));
    }
  };

  /** El adaptador de artículos sobre una sesión que recuerda el SQL (S4). */
  const recordingArticles = () => {
    const session = new RecordingSession(
      Catalog.withPool(harness.pool, harness.catalogName).session,
    );

    return {
      statements: session.statements,
      articles: Catalog.withSession(session, {
        catalogName: harness.catalogName,
      }).articles(),
    };
  };

  const catalog = [
    ["p-1", "Disco A15"],
    ["p-2", "Disco A02"],
    ["p-3", "Funda A15"],
    ["p-4", "Cable"],
  ] as const;

  it("trata los comodines del LIKE como texto literal", async () => {
    await seed([
      ["p-1", "100% algodón"],
      ["p-2", "1000 algodón"],
    ]);

    const percent = await harness.articles.search({
      text: "100%",
      offset: 0,
      limit: 10,
    });
    const underscore = await harness.articles.search({
      text: "_",
      offset: 0,
      limit: 10,
    });

    expect(idsOf(percent)).toEqual(["p-1"]);
    // Sin escapar, "_" sería "cualquier carácter" y traería los dos.
    expect(idsOf(underscore)).toEqual([]);
  });

  it("el desplazamiento viaja al SQL y conserva el orden por nombre", async () => {
    await seed(catalog);

    const page = await harness.articles.search({ offset: 1, limit: 2 });

    // Orden plegado: "cable", "disco a02", "disco a15", "funda a15".
    expect(idsOf(page)).toEqual(["p-2", "p-1"]);
  });

  it('la comparación del keyset lleva collate "C" en sus dos columnas', async () => {
    await seed(catalog);
    const { articles, statements } = recordingArticles();

    await articles.search({
      offset: 0,
      limit: 1,
      cursor: { matchScore: null, nameFolded: "disco a15", id: "p-1" },
    });

    const keyset = statements.find((text) =>
      text.includes("where (name_folded, id) >"),
    );

    expect(keyset).toBeDefined();
    // Sin el `collate "C"` el planner no usa el índice como rango (S4, L7).
    expect(keyset).toContain('($1 collate "C", $2 collate "C")');
  });

  it("instala pg_trgm y crea el índice trigram sobre el nombre plegado", async () => {
    const extension = await harness.pool.query<{ schema: string }>(
      `select n.nspname as schema
         from pg_extension e
         join pg_namespace n on n.oid = e.extnamespace
        where e.extname = 'pg_trgm'`,
    );
    const extensionSchema = extension.rows[0]?.schema;

    expect(extensionSchema).toBeDefined();

    const articles = schemaNameOf(harness.catalogName, "articles");
    const { rows } = await harness.pool.query<{ indexdef: string }>(
      `select indexdef from pg_indexes
        where schemaname = $1 and indexname = 'articles_name_folded_trgm'`,
      [articles],
    );

    expect(rows).toHaveLength(1);
    // El opclass se resuelve desde el esquema real de la extensión, no desde el
    // `search_path` de la conexión (S9).
    expect(rows[0]?.indexdef).toContain(`${extensionSchema}.gin_trgm_ops`);
    expect(rows[0]?.indexdef).toMatch(/USING gin \(name_folded /);
  });

  it("el índice es sólo velocidad: sin él la búsqueda devuelve lo mismo", async () => {
    await seed([
      ["p-1", "Disco A15"],
      ["p-2", "Funda A15"],
    ]);
    const articles = schemaNameOf(harness.catalogName, "articles");
    const text = "dis a15";

    const withIndex = await harness.articles.search({
      text,
      offset: 0,
      limit: 10,
      counts: "exact",
    });

    await harness.pool.query(
      `drop index ${articles}.articles_name_folded_trgm`,
    );
    const withoutIndex = await harness.articles.search({
      text,
      offset: 0,
      limit: 10,
      counts: "exact",
    });

    expect(idsOf(withoutIndex)).toEqual(idsOf(withIndex));
    expect(withoutIndex.total).toBe(withIndex.total);
  });
});
