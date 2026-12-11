import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import ArticleQueries from "../../src/core/application/article/articleQueries.js";
import type {
  ArticleSearchInput,
  ArticleSearchResult,
} from "../../src/core/application/article/index.js";
import Article from "../../src/core/domain/article/article.js";
import Category from "../../src/core/domain/category/category.js";
import InMemoryArticleRepository from "../../src/infrastructure/inMemoryArticleRepository.js";
import InMemoryCompatibilityRepository from "../../src/infrastructure/inMemoryCompatibilityRepository.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

/** La categoría de los artículos: la búsqueda no la mira, sólo la guarda. */
const celulares = new Category("cat-cel", "Celulares", []);

/** Un artículo válido: la búsqueda sólo lee el nombre y el id. */
const articleOf = (id: string, name: string): Article =>
  new Article({
    id,
    name,
    category: celulares,
    attributes: [],
    values: [],
    variants: [{ id: `v-${id}`, name, sku: `SKU-${id}`, attributes: [] }],
  });

/**
 * El catálogo de la paridad: nombres que se pisan, se pliegan igual, empatan en
 * coincidencias y hasta llevan un comodín de `LIKE`.
 */
const seeds = [
  ["p-1", "Disco A15"],
  ["p-2", "Disco A02"],
  ["p-3", "Funda A15"],
  ["p-4", "cable hdmi"],
  ["p-5", "DISCO a15"],
  ["p-6", "100% algodón"],
  ["p-7", "Ámbar"],
  ["p-8", 'Pantalla A15 6.1"'],
] as const;

/** Lo que las dos implementaciones tienen que contestar igual. */
const snapshotOf = (result: ArticleSearchResult) => ({
  ids: result.items.map((item) => item.article.id),
  ...(result.total === undefined ? {} : { total: result.total }),
  ...(result.catalogTotal === undefined
    ? {}
    : { catalogTotal: result.catalogTotal }),
  offset: result.offset,
  limit: result.limit,
  hasMore: result.hasMore,
  nextCursor: result.nextCursor,
});

/** Los pedidos que recorren la spec: tokens, comodines, conteos y ventana. */
const requests: readonly ArticleSearchInput[] = [
  {},
  { text: "dis" },
  { text: "dis a15" },
  { text: "A15 DIS" },
  { text: "   " },
  { text: "100%" },
  { text: "zzz" },
  { text: "dis", counts: "none" },
  { page: { limit: 3 } },
  { text: "a15", page: { limit: 2 } },
];

describe("Paridad de la búsqueda entre memoria y PostgreSQL (S10)", () => {
  let harness: PostgresHarness;
  let memory: ArticleQueries;
  let postgres: ArticleQueries;

  beforeAll(async () => {
    harness = await openHarness("paridad_busqueda");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.categories.save(celulares);

    const inMemory = new InMemoryArticleRepository();

    for (const [id, name] of seeds) {
      await harness.articles.insert(articleOf(id, name));
      await inMemory.insert(articleOf(id, name));
    }

    // El puerto de compatibilidad no se lee: ningún pedido pide equipo (S24).
    memory = new ArticleQueries(
      inMemory,
      new InMemoryCompatibilityRepository(),
    );
    postgres = new ArticleQueries(
      harness.articles,
      new InMemoryCompatibilityRepository(),
    );
  });

  for (const [index, request] of requests.entries()) {
    it(`contesta igual el pedido ${index + 1}: ${JSON.stringify(request)}`, async () => {
      const expected = snapshotOf(await memory.search(request));
      const actual = snapshotOf(await postgres.search(request));

      expect(actual).toEqual(expected);
    });
  }

  it("recorre las páginas con el mismo cursor y en el mismo orden", async () => {
    const walk = async (queries: ArticleQueries): Promise<unknown[]> => {
      const pages: unknown[] = [];
      let cursor: string | undefined;

      for (let page = 0; page < seeds.length; page += 1) {
        const result = await queries.search({
          text: "dis a15",
          page: {
            limit: 2,
            ...(cursor === undefined ? {} : { cursor }),
          },
        });

        pages.push(snapshotOf(result));

        if (result.nextCursor === null) {
          return pages;
        }

        cursor = result.nextCursor;
      }

      throw new Error("la paginación no terminó: el cursor no cierra");
    };

    const fromMemory = await walk(memory);
    const fromPostgres = await walk(postgres);

    // Los ids recorridos son todas las coincidencias, sin repetir ni saltear: el
    // catálogo tiene cinco nombres con "dis" o "a15", y el empate de nombre entre
    // "Disco A15" y "DISCO a15" lo desempata el id.
    const ids = fromPostgres.flatMap(
      (page) => (page as { ids: readonly string[] }).ids,
    );

    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(["p-1", "p-2", "p-3", "p-5", "p-8"]);
    expect(fromPostgres).toEqual(fromMemory);
  });

  it("sin tokens recorre todas las páginas con el mismo cursor", async () => {
    const walk = async (queries: ArticleQueries): Promise<unknown[]> => {
      const pages: unknown[] = [];
      let cursor: string | undefined;

      for (let page = 0; page < seeds.length; page += 1) {
        const result = await queries.search({
          page: {
            limit: 5,
            ...(cursor === undefined ? {} : { cursor }),
          },
        });

        pages.push(snapshotOf(result));

        if (result.nextCursor === null) {
          return pages;
        }

        cursor = result.nextCursor;
      }

      throw new Error("la paginación no terminó: el cursor no cierra");
    };

    expect(await walk(postgres)).toEqual(await walk(memory));
  });
});
