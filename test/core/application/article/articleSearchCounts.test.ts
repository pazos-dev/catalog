import { describe, expect, it } from "vitest";

import ArticleQueries from "../../../../src/core/application/article/articleQueries.js";
import {
  DEFAULT_COUNT_TTL_SECONDS,
  type ArticleSearchCountCache,
  type ArticleSearchCounts,
  type ArticleSearchResult,
} from "../../../../src/core/application/article/index.js";
import Article from "../../../../src/core/domain/article/article.js";
import type { ArticleFilter } from "../../../../src/core/domain/article/articleQuery.js";
import type ArticleRepository from "../../../../src/core/domain/article/articleRepository.js";
import type { ArticleState } from "../../../../src/core/domain/article/articleRepository.js";
import Category from "../../../../src/core/domain/category/category.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";
import InMemoryCompatibilityRepository from "../../../../src/infrastructure/inMemoryCompatibilityRepository.js";

/** La categoría de los artículos de prueba: la búsqueda no la mira. */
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

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (result: ArticleSearchResult): readonly string[] =>
  result.items.map((item) => item.article.id);

/**
 * Adaptador real que recuerda los filtros que recibió.
 *
 * La caché de conteos existe para evitar la pasada completa, y lo único que se puede
 * observar desde afuera es lo que el puerto pide: `counts: "none"` es esa prueba.
 */
class RecordingArticleRepository implements ArticleRepository {
  readonly filters: ArticleFilter[] = [];

  constructor(private readonly inner: InMemoryArticleRepository) {}

  async findById(id: string): Promise<Article | null> {
    return this.inner.findById(id);
  }

  async stateOf(id: string): Promise<ArticleState | null> {
    return this.inner.stateOf(id);
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return this.inner.findByVariantSku(sku);
  }

  async insert(article: Article): Promise<void> {
    await this.inner.insert(article);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    await this.inner.update(article, expectedRevision);
  }

  async remove(id: string): Promise<void> {
    await this.inner.remove(id);
  }

  async search(filter: ArticleFilter) {
    this.filters.push(filter);

    return this.inner.search(filter);
  }
}

/** Caché de conteos de prueba: guarda en memoria y deja ver qué recibió. */
class RecordingCountCache implements ArticleSearchCountCache {
  readonly reads: string[] = [];
  readonly writes: {
    key: string;
    value: ArticleSearchCounts;
    ttl: number;
  }[] = [];
  private readonly entries = new Map<string, ArticleSearchCounts>();

  read(key: string): ArticleSearchCounts | null {
    this.reads.push(key);

    return this.entries.get(key) ?? null;
  }

  write(key: string, value: ArticleSearchCounts, ttlSeconds: number): void {
    this.writes.push({ key, value, ttl: ttlSeconds });
    this.entries.set(key, value);
  }
}

/** Los artículos del catálogo de prueba. */
const catalog = (): readonly Article[] => [
  articleOf("p-1", "Disco A15"),
  articleOf("p-2", "Disco A02"),
  articleOf("p-3", "Funda A15"),
  articleOf("p-4", "Cable"),
];

/** El motor y el adaptador real, con la caché que se le pida. */
const scenarioWith = async (
  cache?: ArticleSearchCountCache | null,
  ttlSeconds = 60,
) => {
  const inner = new InMemoryArticleRepository();

  for (const article of catalog()) {
    await inner.insert(article);
  }

  const repository = new RecordingArticleRepository(inner);
  const queries = new ArticleQueries(
    repository,
    new InMemoryCompatibilityRepository(),
    // `undefined` deja la caché por omisión del motor; `null` la apaga (S8).
    cache === undefined
      ? undefined
      : cache === null
        ? null
        : { cache, ttlSeconds },
  );

  return {
    repository,
    queries,
    insert: async (article: Article) => {
      await repository.insert(article);
    },
  };
};

describe("ArticleQueries: conteos optativos (S7)", () => {
  it("no cuenta por omisión: `total` y `catalogTotal` sólo viajan si se piden", async () => {
    const { queries, repository } = await scenarioWith();

    const result = await queries.search({ text: "dis" });

    // El default es no contar: la página no paga la pasada completa (S7, L12).
    expect(result).not.toHaveProperty("total");
    expect(result).not.toHaveProperty("catalogTotal");
    expect(repository.filters[0]).toMatchObject({ counts: "none" });
  });

  it("cuenta los dos números cuando se piden con counts exact", async () => {
    const { queries, repository } = await scenarioWith();

    const result = await queries.search({ text: "dis", counts: "exact" });

    // "Disco A15" y "Disco A02" entran por "dis"; el catálogo tiene cuatro.
    expect(result.total).toBe(2);
    expect(result.catalogTotal).toBe(4);
    expect(repository.filters[0]).toMatchObject({ counts: "exact" });
  });

  it("los conteos pedidos no cambian la ventana ni el cursor", async () => {
    const { queries } = await scenarioWith();
    const page = { offset: 1, limit: 2 };

    const defaulted = await queries.search({ page });
    const counted = await queries.search({ page, counts: "exact" });

    expect(idsOf(counted)).toEqual(idsOf(defaulted));
    expect(counted).toMatchObject({ offset: 1, limit: 2 });
    expect(counted.nextCursor).toBe(defaulted.nextCursor);
    expect(counted.hasMore).toBe(defaulted.hasMore);
  });

  it("un texto en blanco sin conteos tampoco los devuelve", async () => {
    const { queries } = await scenarioWith();

    const result = await queries.search({ text: "   " });

    expect(idsOf(result)).toEqual(["p-4", "p-2", "p-1", "p-3"]);
    expect(result).not.toHaveProperty("total");
    expect(result).not.toHaveProperty("catalogTotal");
  });
});

describe("ArticleQueries: caché de conteos (S8)", () => {
  it("el TTL por omisión del motor es de 30 segundos", () => {
    expect(DEFAULT_COUNT_TTL_SECONDS).toBe(30);
  });

  it("guarda los conteos con el TTL del llamador y la clave ordenada", async () => {
    const cache = new RecordingCountCache();
    const { queries } = await scenarioWith(cache, 30);

    await queries.search({ text: "dis a15", counts: "exact" });

    expect(cache.writes).toEqual([
      { key: "a15 dis", value: { total: 3, catalogTotal: 4 }, ttl: 30 },
    ]);
  });

  it("reusa los conteos cacheados sin volver a contarlos", async () => {
    const cache = new RecordingCountCache();
    const { queries, repository } = await scenarioWith(cache);

    const first = await queries.search({ text: "dis", counts: "exact" });
    const second = await queries.search({
      text: "dis",
      page: { limit: 1 },
      counts: "exact",
    });

    expect(second.total).toBe(first.total);
    expect(second.catalogTotal).toBe(first.catalogTotal);
    // La segunda lectura no pide conteos: la pasada completa no ocurre (S7, S8).
    expect(repository.filters[1]).toMatchObject({ counts: "none" });
    expect(cache.writes).toHaveLength(1);
  });

  it("la clave no depende del orden en que llegaron los tokens", async () => {
    const cache = new RecordingCountCache();
    const { queries } = await scenarioWith(cache);

    await queries.search({ text: "dis a15", counts: "exact" });
    await queries.search({ text: "a15 dis", counts: "exact" });

    expect(cache.reads).toEqual(["a15 dis", "a15 dis"]);
    expect(cache.writes).toHaveLength(1);
  });

  it("no toca la caché cuando no se piden conteos", async () => {
    const cache = new RecordingCountCache();
    const { queries } = await scenarioWith(cache);

    await queries.search({ text: "dis", counts: "none" });

    expect(cache.reads).toEqual([]);
    expect(cache.writes).toEqual([]);
  });

  it("no refresca el número con un alta: sin invalidación manda el TTL", async () => {
    const cache = new RecordingCountCache();
    const { queries, insert } = await scenarioWith(cache);

    const before = await queries.search({ text: "cable", counts: "exact" });
    await insert(articleOf("p-5", "Cable HDMI"));
    const after = await queries.search({ text: "cable", counts: "exact" });

    expect(before.total).toBe(1);
    // El alta no invalida: el número sigue siendo el cacheado hasta que expire (S8).
    expect(after.total).toBe(1);
    expect(cache.writes).toHaveLength(1);
  });

  it("sin caché inyectada el motor cachea igual, con el TTL por omisión", async () => {
    const { queries, repository } = await scenarioWith();

    await queries.search({ text: "dis", counts: "exact" });
    await queries.search({ text: "dis", counts: "exact" });

    // La caché por omisión evita la segunda pasada completa: el puerto cuenta una
    // sola vez y la segunda lectura llega sin pedir conteos (S7, S8).
    expect(repository.filters.map((filter) => filter.counts)).toEqual([
      "exact",
      "none",
    ]);
  });

  it("con null en el constructor no hay caché", async () => {
    const { queries, repository } = await scenarioWith(null);

    await queries.search({ text: "dis", counts: "exact" });
    await queries.search({ text: "dis", counts: "exact" });

    // Sin caché cada búsqueda cuenta: el motor no elige por su cuenta (S8).
    expect(repository.filters.map((filter) => filter.counts)).toEqual([
      "exact",
      "exact",
    ]);
  });

  it("cachea la ventana y el cursor sin tocarlos", async () => {
    const cache = new RecordingCountCache();
    const { queries } = await scenarioWith(cache);

    const first = await queries.search({ page: { limit: 1 }, counts: "exact" });
    const second = await queries.search({
      page: { limit: 1, cursor: first.nextCursor ?? "" },
      counts: "exact",
    });

    expect(idsOf(first)).toEqual(["p-4"]);
    expect(idsOf(second)).toEqual(["p-2"]);
    expect(second.total).toBe(4);
  });
});
