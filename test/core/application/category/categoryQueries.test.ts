import { describe, expect, it } from "vitest";

import { InvalidPageError } from "../../../../src/core/application/category/categoryErrors.js";
import CategoryQueries from "../../../../src/core/application/category/categoryQueries.js";
import type { CategorySearchResult } from "../../../../src/core/application/category/categoryQueries.js";
import Category from "../../../../src/core/domain/category/category.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";

/** Una categoría de partida: la consulta solo lee nombres y ids. */
interface Seed {
  id: string;
  name: string;
}

/** El adaptador real y las categorías que ya viven en él. */
interface Scenario {
  repository: InMemoryCategoryRepository;
  queries: CategoryQueries;
  categories: readonly Category[];
}

const scenario = async (seeds: readonly Seed[]): Promise<Scenario> => {
  const repository = new InMemoryCategoryRepository();
  const categories = seeds.map((seed) => new Category(seed.id, seed.name));

  for (const category of categories) {
    await repository.save(category);
  }

  return { repository, queries: new CategoryQueries(repository), categories };
};

/** 25 categorías numeradas: alcanzan para dos páginas y para una vacía. */
const manySeeds = (count: number): readonly Seed[] =>
  Array.from({ length: count }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");

    return { id: `cat-${number}`, name: `Categoría ${number}` };
  });

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (result: CategorySearchResult): readonly string[] =>
  result.items.map((category) => category.id);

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

describe("CategoryQueries", () => {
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
      { id: "cat-1", name: "Celulares" },
      { id: "cat-2", name: "Carnes" },
      { id: "cat-3", name: "CELULARES baratos" },
    ]);

    const result = await queries.search({ text: "celu" });

    expect(result.total).toBe(2);
    expect(idsOf(result)).toEqual(["cat-1", "cat-3"]);
  });

  it("devuelve la página siguiente con el offset pedido", async () => {
    const { queries } = await scenario(manySeeds(25));

    const result = await queries.search({ page: { offset: 20 } });

    expect(result.offset).toBe(20);
    expect(result.limit).toBe(20);
    expect(result.total).toBe(25);
    expect(idsOf(result)).toEqual([
      "cat-21",
      "cat-22",
      "cat-23",
      "cat-24",
      "cat-25",
    ]);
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
      { id: "cat-1", name: "Celúlares" },
      { id: "cat-2", name: "Carnes" },
    ]);

    const result = await queries.search({ text: "celu" });

    expect(idsOf(result)).toEqual(["cat-1"]);
    expect(result.total).toBe(1);
  });

  it("ordena por nombre sin mirar mayúsculas ni acentos y desempata por id", async () => {
    const { queries } = await scenario([
      { id: "cat-b", name: "ÁRBOL" },
      { id: "cat-a", name: "arbol" },
      { id: "cat-c", name: "Banana" },
      { id: "cat-d", name: "Zeta" },
    ]);

    const result = await queries.search({});

    expect(idsOf(result)).toEqual(["cat-a", "cat-b", "cat-c", "cat-d"]);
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

  it("no muta el repositorio: las categorías siguen siendo las mismas", async () => {
    const { repository, queries, categories } = await scenario(manySeeds(25));

    const first = await queries.search({ text: "categoria 1" });
    const second = await queries.search({ text: "categoria 1" });

    expect(idsOf(second)).toEqual(idsOf(first));
    for (const category of categories) {
      expect(await repository.findById(category.id)).toBe(category);
    }
  });
});
