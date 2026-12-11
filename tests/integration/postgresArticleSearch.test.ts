import type { QueryResult, QueryResultRow } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import type { ArticlePage } from "../../src/core/domain/article/articleQuery.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import {
  Catalog,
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
 * consulta y no su efecto, que ya cubre la suite de paridad.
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

describe("Búsqueda de artículos: lo que sólo PostgreSQL muestra (S1-S3)", () => {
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

  /** El adaptador de artículos sobre una sesión que recuerda el SQL. */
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
    expect(underscore.total).toBe(0);
  });

  it("el desplazamiento viaja al SQL y conserva el orden por nombre", async () => {
    await seed(catalog);

    const page = await harness.articles.search({ offset: 1, limit: 2 });

    // Orden plegado: "cable", "disco a02", "disco a15", "funda a15".
    expect(idsOf(page)).toEqual(["p-2", "p-1"]);
  });

  it("el total cuenta a los que entran por algún token, no la ventana (S2)", async () => {
    await seed(catalog);

    const page = await harness.articles.search({
      text: "dis a15",
      offset: 0,
      limit: 1,
    });

    expect(idsOf(page)).toEqual(["p-1"]);
    // Tres entran por alguno de los dos tokens; la ventana trajo uno.
    expect(page.total).toBe(3);
    expect(page.catalogTotal).toBe(4);
  });

  it("ordena por coincidencias sólo con dos o más tokens (S3, L11)", async () => {
    await seed(catalog);
    const { articles, statements } = recordingArticles();

    await articles.search({ text: "dis a15", offset: 0, limit: 10 });
    await articles.search({ text: "dis", offset: 0, limit: 10 });
    await articles.search({ text: "   ", offset: 0, limit: 10 });

    const windows = statements.filter((text) => text.includes("match_score"));
    const [scored, single, blank] = windows;

    expect(windows).toHaveLength(3);
    // Con un token el score es constante: ordenar por él sólo cambia el plan (L11).
    expect(scored).toContain(
      'order by match_score desc, name_folded collate "C"',
    );
    expect(single).toContain('order by name_folded collate "C"');
    expect(single).not.toContain("match_score desc");
    // Un texto en blanco no deja tokens ni patrones: no hay LIKE que aplicar (S1).
    expect(blank).not.toContain("match_score desc");
    expect(blank).not.toContain(" like ");
  });
});
