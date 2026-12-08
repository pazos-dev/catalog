import { describe, expect, it } from "vitest";

import { InvalidPageError } from "../../../../src/core/application/shared/invalidPageError.js";
import ArticleQueries from "../../../../src/core/application/article/articleQueries.js";
import type { ArticleSearchResult } from "../../../../src/core/application/article/articleQueries.js";
import Category from "../../../../src/core/domain/category/category.js";
import Article from "../../../../src/core/domain/article/article.js";
import type { ArticleVariantData } from "../../../../src/core/domain/article/articleVariant.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";

/** La categoría que comparten los artículos de la consulta. */
const celulares = new Category("cat-cel", "Celulares", []);

/** La variante base que el motor arma para un artículo sin ejes. */
const varianteBase = (name: string): readonly ArticleVariantData[] => [
  { id: `v-${name}`, name, sku: `SKU-${name}`, attributes: [] },
];

/** Un artículo de partida: la consulta solo lee nombres e ids. */
interface Seed {
  id: string;
  name: string;
}

/** El adaptador real y los artículos que ya viven en él. */
interface Scenario {
  repository: InMemoryArticleRepository;
  queries: ArticleQueries;
  articles: readonly Article[];
}

const scenario = async (seeds: readonly Seed[]): Promise<Scenario> => {
  const repository = new InMemoryArticleRepository();
  const articles = seeds.map(
    (seed) =>
      new Article({
        id: seed.id,
        name: seed.name,
        category: celulares,
        attributes: [],
        values: [],
        variants: varianteBase(seed.name),
      }),
  );

  for (const article of articles) {
    await repository.insert(article);
  }

  return { repository, queries: new ArticleQueries(repository), articles };
};

/** 25 artículos numerados: alcanzan para dos páginas y para una vacía. */
const manySeeds = (count: number): readonly Seed[] =>
  Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");

    return { id: `p-${number}`, name: `Artículo ${number}` };
  });

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (result: ArticleSearchResult): readonly string[] =>
  result.items.map((article) => article.id);

/** Captura el rechazo: la página inválida se distingue por su código. */
const rejectionOf = async (
  operation: () => Promise<unknown>,
): Promise<Error> => {
  try {
    await operation();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }

    throw error;
  }

  throw new Error("se esperaba un rechazo");
};

describe("ArticleQueries", () => {
  it("devuelve la primera página por defecto: offset 0 y límite 20", async () => {
    const { queries } = await scenario(manySeeds(25));

    const result = await queries.search({});

    expect(result.offset).toBe(0);
    expect(result.limit).toBe(20);
    expect(result.total).toBe(25);
    expect(idsOf(result)).toEqual(
      manySeeds(25)
        .slice(0, 20)
        .map((seed) => seed.id),
    );
  });

  it("cuenta el total del filtro, no el de la ventana devuelta", async () => {
    const { queries } = await scenario([
      { id: "p-1", name: "Celulares" },
      { id: "p-2", name: "Carnes" },
      { id: "p-3", name: "CELULARES baratos" },
    ]);

    const result = await queries.search({ text: "celu" });

    expect(result.total).toBe(2);
    expect(idsOf(result)).toEqual(["p-1", "p-3"]);
  });

  it("informa el total del catálogo aunque el filtro acote la búsqueda", async () => {
    const { queries } = await scenario([
      { id: "p-1", name: "Celulares" },
      { id: "p-2", name: "Carnes" },
      { id: "p-3", name: "CELULARES baratos" },
    ]);

    const result = await queries.search({ text: "celu" });

    expect(result.total).toBe(2);
    expect(result.catalogTotal).toBe(3);
  });

  it("iguala catalogTotal y total cuando no hay texto", async () => {
    const { queries } = await scenario([
      { id: "p-1", name: "Celulares" },
      { id: "p-2", name: "Carnes" },
    ]);

    const all = await queries.search({});
    const windowed = await queries.search({ page: { offset: 1, limit: 1 } });

    expect(all.catalogTotal).toBe(all.total);
    expect(windowed.catalogTotal).toBe(2);
    expect(windowed.total).toBe(2);
    expect(windowed.items).toHaveLength(1);
  });

  it("mantiene catalogTotal con una página más allá del total", async () => {
    const { queries } = await scenario([
      { id: "p-1", name: "Celulares" },
      { id: "p-2", name: "Carnes" },
      { id: "p-3", name: "Zapatos" },
    ]);

    const result = await queries.search({ text: "celu", page: { offset: 10 } });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(1);
    expect(result.catalogTotal).toBe(3);
  });

  it("devuelve la página siguiente con el offset pedido", async () => {
    const { queries } = await scenario(manySeeds(25));

    const result = await queries.search({ page: { offset: 20 } });

    expect(result.offset).toBe(20);
    expect(result.limit).toBe(20);
    expect(result.total).toBe(25);
    expect(idsOf(result)).toEqual(["p-21", "p-22", "p-23", "p-24", "p-25"]);
  });

  it("devuelve una página vacía cuando se pasa del total, sin tocar el total", async () => {
    const { queries } = await scenario(manySeeds(25));

    const result = await queries.search({ page: { offset: 100 } });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(25);
    expect(result.offset).toBe(100);
  });

  it("filtra por nombre sin mirar mayúsculas ni acentos", async () => {
    const { queries } = await scenario([
      { id: "p-1", name: "Celúlares" },
      { id: "p-2", name: "Carnes" },
    ]);

    const result = await queries.search({ text: "celu" });

    expect(idsOf(result)).toEqual(["p-1"]);
    expect(result.total).toBe(1);
  });

  it("ordena por nombre sin mirar mayúsculas ni acentos y desempata por id", async () => {
    const { queries } = await scenario([
      { id: "p-b", name: "ÁRBOL" },
      { id: "p-a", name: "arbol" },
      { id: "p-c", name: "Banana" },
      { id: "p-d", name: "Zeta" },
    ]);

    const result = await queries.search({});

    expect(idsOf(result)).toEqual(["p-a", "p-b", "p-c", "p-d"]);
  });

  it("acepta los bordes del límite: 1 y 100", async () => {
    const { queries } = await scenario(manySeeds(25));

    const smallest = await queries.search({ page: { limit: 1 } });
    const largest = await queries.search({ page: { limit: 100 } });

    expect(smallest.items).toHaveLength(1);
    expect(smallest.limit).toBe(1);
    expect(largest.items).toHaveLength(25);
    expect(largest.limit).toBe(100);
  });

  it("rechaza el límite 0 como página inválida", async () => {
    const { queries } = await scenario(manySeeds(3));

    const rejection = await rejectionOf(() =>
      queries.search({ page: { limit: 0 } }),
    );

    expect(rejection).toBeInstanceOf(InvalidPageError);
    expect(rejection).toMatchObject({ code: "PAGE_INVALID" });
    expect(rejection.message).toContain("0");
  });

  it("rechaza el límite 101 como página inválida", async () => {
    const { queries } = await scenario(manySeeds(3));

    const rejection = await rejectionOf(() =>
      queries.search({ page: { limit: 101 } }),
    );

    expect(rejection).toBeInstanceOf(InvalidPageError);
    expect(rejection).toMatchObject({ code: "PAGE_INVALID" });
    expect(rejection.message).toContain("101");
  });

  it("rechaza el offset negativo como página inválida", async () => {
    const { queries } = await scenario(manySeeds(3));

    const rejection = await rejectionOf(() =>
      queries.search({ page: { offset: -1 } }),
    );

    expect(rejection).toBeInstanceOf(InvalidPageError);
    expect(rejection).toMatchObject({ code: "PAGE_INVALID" });
    expect(rejection.message).toContain("-1");
  });

  it("rechaza un offset o un límite que no sean enteros", async () => {
    const { queries } = await scenario(manySeeds(3));

    const offsetRejection = await rejectionOf(() =>
      queries.search({ page: { offset: 1.5 } }),
    );
    const limitRejection = await rejectionOf(() =>
      queries.search({ page: { limit: 2.5 } }),
    );

    expect(offsetRejection).toBeInstanceOf(InvalidPageError);
    expect(offsetRejection).toMatchObject({ code: "PAGE_INVALID" });
    expect(limitRejection).toBeInstanceOf(InvalidPageError);
    expect(limitRejection).toMatchObject({ code: "PAGE_INVALID" });
  });

  it("no muta el repositorio: los artículos siguen siendo los mismos", async () => {
    const { repository, queries, articles } = await scenario(manySeeds(25));

    const first = await queries.search({ text: "artículo 1" });
    const second = await queries.search({ text: "artículo 1" });

    expect(idsOf(second)).toEqual(idsOf(first));
    for (const article of articles) {
      expect(await repository.findById(article.id)).toBe(article);
    }
  });
});
