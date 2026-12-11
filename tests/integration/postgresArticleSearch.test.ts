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
 * consulta y no su efecto, que ya cubre la suite de paridad.
 */
class RecordingSession implements SqlSession {
  readonly statements: string[] = [];
  /** Las sentencias con sus parámetros: el `limit` que viaja no está en el texto. */
  readonly calls: { text: string; values: readonly unknown[] }[] = [];

  constructor(private readonly inner: SqlSession) {}

  async query<Row extends QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<Row>> {
    this.statements.push(text);
    this.calls.push({ text, values: values ?? [] });

    return this.inner.query<Row>(text, values);
  }

  transaction<T>(
    work: () => Promise<T>,
    options?: TransactionOptions,
  ): Promise<T> {
    return this.inner.transaction(work, options);
  }
}

describe("Búsqueda de artículos: lo que sólo PostgreSQL muestra (S1-S5, S7, S9)", () => {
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
      calls: session.calls,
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

  it("sin counts pedidos no corre la pasada de conteo y no devuelve las claves (S7)", async () => {
    await seed(catalog);
    const { articles, statements } = recordingArticles();

    const page = await articles.search({
      text: "dis a15",
      offset: 0,
      limit: 1,
      counts: "none",
    });

    expect(idsOf(page)).toEqual(["p-1"]);
    expect(page).not.toHaveProperty("total");
    expect(page).not.toHaveProperty("catalogTotal");
    // La consulta de conteo es la pasada completa que `counts: "none"` evita (S7).
    expect(
      statements.filter((text) => text.includes("as catalog_total")),
    ).toEqual([]);
  });

  it("con counts exact corre la pasada de conteo y devuelve los dos números (S7)", async () => {
    await seed(catalog);
    const { articles, statements } = recordingArticles();

    const page = await articles.search({
      text: "dis a15",
      offset: 0,
      limit: 1,
      counts: "exact",
    });

    expect(idsOf(page)).toEqual(["p-1"]);
    expect(page.total).toBe(3);
    expect(page.catalogTotal).toBe(4);
    expect(
      statements.filter((text) => text.includes("as catalog_total")),
    ).toHaveLength(1);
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

  it('sin tokens el keyset compara nombre e id con collate "C" (S4)', async () => {
    await seed(catalog);
    const { articles, calls } = recordingArticles();

    await articles.search({
      offset: 0,
      limit: 2,
      cursor: { matchScore: null, nameFolded: "disco a02", id: "p-2" },
    });

    const window = calls.find((call) =>
      call.text.includes("where (name_folded, id) >"),
    );

    expect(window).toBeDefined();
    // El `collate "C"` es obligatorio en la comparación: sin él el planner no usa
    // el índice como rango (S4, L7).
    expect(window?.text).toContain(
      '(name_folded, id) > ($1 collate "C", $2 collate "C")',
    );
    // Con cursor no hay desplazamiento que sumar: el cursor ya es la posición.
    expect(window?.text).not.toContain("offset");
  });

  it('con dos tokens el keyset ordena por score y lleva collate "C" (S4, L7)', async () => {
    await seed(catalog);
    const { articles, calls } = recordingArticles();

    await articles.search({
      text: "dis a15",
      offset: 0,
      limit: 2,
      cursor: { matchScore: 2, nameFolded: "disco a15", id: "p-1" },
    });

    const window = calls.find((call) =>
      call.text.includes("where (match_score <"),
    );

    expect(window).toBeDefined();
    // Menos coincidencias, o las mismas y después en el nombre y el id (S4).
    expect(window?.text).toContain(
      "(match_score < $3 or (match_score = $3 and",
    );
    expect(window?.text).toContain(
      '(name_folded, id) > ($4 collate "C", $5 collate "C")',
    );
  });

  it("la ventana lee una fila de más, con y sin cursor (S5)", async () => {
    await seed(catalog);
    const { articles, calls } = recordingArticles();

    await articles.search({ offset: 0, limit: 5 });
    await articles.search({
      offset: 0,
      limit: 5,
      cursor: { matchScore: null, nameFolded: "disco a02", id: "p-2" },
    });

    const windows = calls.filter((call) => call.text.includes(" limit "));
    const [windowed, keyset] = windows;

    expect(windows).toHaveLength(2);
    // El límite que viaja es el pedido más la fila que revela si hay página (S5).
    expect(windowed?.values).toEqual([6, 0]);
    expect(keyset?.values).toEqual(["disco a02", "p-2", 6]);
  });

  it("instala pg_trgm y crea el índice trigram con el opclass cualificado (S9)", async () => {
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
    // El opclass se resuelve desde el esquema real de la extensión y no desde el
    // `search_path` de la conexión: sin cualificarlo, esta máquina falla con 42704 (S9).
    expect(rows[0]?.indexdef).toContain(`${extensionSchema}.gin_trgm_ops`);
    expect(rows[0]?.indexdef).toMatch(/USING gin \(name_folded /);
  });

  it("el índice trigram es sólo velocidad: sin él la búsqueda devuelve lo mismo (S9)", async () => {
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

    // El índice no cambia el resultado: sólo el plan.
    expect(idsOf(withoutIndex)).toEqual(idsOf(withIndex));
    expect(withoutIndex.total).toBe(withIndex.total);
  });
});
