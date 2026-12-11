import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import {
  decodeArticleCursor,
  type ArticleCursor,
} from "../../src/core/domain/article/articleCursor.js";
import type { ArticlePage } from "../../src/core/domain/article/articleQuery.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import { schemaNameOf } from "../../src/postgres/index.js";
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

/** El cursor que emitió el adaptador, ya decodificado para seguir leyendo. */
const cursorOf = (page: ArticlePage): ArticleCursor => {
  if (page.nextCursor === null) {
    throw new Error("se esperaba un cursor de página siguiente");
  }

  const cursor = decodeArticleCursor(page.nextCursor);

  if (cursor === null) {
    throw new Error(
      "el adaptador emitió un cursor que no se puede decodificar",
    );
  }

  return cursor;
};

describe("Búsqueda de artículos en PostgreSQL", () => {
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

  const catalog = [
    ["p-1", "Disco A15"],
    ["p-2", "Disco A02"],
    ["p-3", "Funda A15"],
    ["p-4", "Cable"],
  ] as const;

  it("encuentra por cualquier token y ordena por cantidad de coincidencias", async () => {
    // Desordenados a propósito: el orden lo decide la búsqueda.
    await seed([
      ["p-3", "Funda A15"],
      ["p-2", "Disco A02"],
      ["p-1", "Disco A15"],
      ["p-4", "Cable"],
    ]);

    const page = await harness.articles.search({
      text: "dis a15",
      offset: 0,
      limit: 10,
    });

    expect(idsOf(page)).toEqual(["p-1", "p-2", "p-3"]);
    expect(page.total).toBe(3);
    expect(page.catalogTotal).toBe(4);
  });

  it("con un solo token mantiene el substring del nombre, sin anclaje", async () => {
    await seed(catalog);

    const page = await harness.articles.search({
      text: "und",
      offset: 0,
      limit: 10,
    });

    expect(idsOf(page)).toEqual(["p-3"]);
  });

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
    expect(idsOf(underscore)).toEqual([]);
  });

  it("sin texto ordena por nombre plegado y conserva el offset", async () => {
    await seed(catalog);

    const page = await harness.articles.search({ offset: 1, limit: 2 });

    expect(idsOf(page)).toEqual(["p-2", "p-1"]);
    expect(page.total).toBe(4);
  });

  it("sigue desde el cursor keyset sin repetir ni saltear", async () => {
    await seed([
      ["p-1", "Disco A15"],
      ["p-2", "Disco A15 azul"],
      ["p-3", "Disco A15 negro"],
      ["p-4", "Disco A02"],
      ["p-5", "Funda A15"],
    ]);
    const text = "dis a15";

    const first = await harness.articles.search({ text, offset: 0, limit: 2 });
    const second = await harness.articles.search({
      text,
      offset: 0,
      limit: 2,
      cursor: cursorOf(first),
    });
    const third = await harness.articles.search({
      text,
      offset: 0,
      limit: 2,
      cursor: cursorOf(second),
    });

    expect(idsOf(first)).toEqual(["p-1", "p-2"]);
    expect(idsOf(second)).toEqual(["p-3", "p-4"]);
    expect(idsOf(third)).toEqual(["p-5"]);
    expect(first.nextCursor).not.toBeNull();
    expect(second.nextCursor).not.toBeNull();
    expect(third.nextCursor).toBeNull();
    // El cursor lleva el score de la última fila entregada (S4).
    expect(cursorOf(first).matchScore).toBe(2);
    expect(cursorOf(second).matchScore).toBe(1);
  });

  it("no manda las claves de conteo cuando se piden sin conteos", async () => {
    await seed(catalog);

    const page = await harness.articles.search({
      text: "dis",
      offset: 0,
      limit: 2,
      counts: "none",
    });

    expect(idsOf(page)).toEqual(["p-2", "p-1"]);
    expect(page).not.toHaveProperty("total");
    expect(page).not.toHaveProperty("catalogTotal");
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
    });

    await harness.pool.query(
      `drop index ${articles}.articles_name_folded_trgm`,
    );
    const withoutIndex = await harness.articles.search({
      text,
      offset: 0,
      limit: 10,
    });

    expect(idsOf(withoutIndex)).toEqual(idsOf(withIndex));
    expect(withoutIndex.total).toBe(withIndex.total);
  });
});
