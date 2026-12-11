import { describe, expect, it } from "vitest";

import ArticleQueries from "../../../../src/core/application/article/articleQueries.js";
import type {
  ArticleSearchInput,
  ArticleSearchResult,
} from "../../../../src/core/application/article/index.js";
import { InvalidCursorError } from "../../../../src/core/application/shared/invalidCursorError.js";
import { InvalidPageError } from "../../../../src/core/application/shared/invalidPageError.js";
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

/** Captura el rechazo: hay reglas que se distinguen por clase y por código. */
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

/**
 * Adaptador real que recuerda los filtros que recibió.
 *
 * El puerto es la interfaz pública del motor: lo que el adaptador ve es lo que el
 * llamador puede observar de la resolución de la página y de los conteos.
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

/** El motor y los artículos ya guardados en el adaptador real. */
interface Scenario {
  repository: RecordingArticleRepository;
  queries: ArticleQueries;
  insert(article: Article): Promise<void>;
}

/** Arma el motor sobre el adaptador real. */
const scenarioWith = async (seeds: readonly Article[]): Promise<Scenario> => {
  const inner = new InMemoryArticleRepository();

  for (const article of seeds) {
    await inner.insert(article);
  }

  const repository = new RecordingArticleRepository(inner);
  const queries = new ArticleQueries(
    repository,
    new InMemoryCompatibilityRepository(),
  );

  return {
    repository,
    queries,
    insert: async (article: Article) => {
      await repository.insert(article);
    },
  };
};

/** Los artículos del catálogo de prueba: tres nombres que se pisan. */
const catalog = (): readonly Article[] => [
  articleOf("p-1", "Disco A15"),
  articleOf("p-2", "Disco A02"),
  articleOf("p-3", "Funda A15"),
  articleOf("p-4", "Cable"),
];

describe("ArticleQueries: tokens y orden (S1-S3)", () => {
  it("entra el artículo si algún token aparece en el nombre", async () => {
    const { queries } = await scenarioWith(catalog());

    const result = await queries.search({ text: "dis a15" });

    expect(idsOf(result)).toEqual(["p-1", "p-2", "p-3"]);
  });

  it("ordena por cantidad de coincidencias antes que por nombre", async () => {
    const { queries } = await scenarioWith([
      articleOf("p-1", "Funda A15"),
      articleOf("p-2", "Disco A15"),
      articleOf("p-3", "Cable"),
    ]);

    const result = await queries.search({ text: "dis a15" });

    // "Disco A15" coincide con los dos tokens; "Funda A15" con uno.
    expect(idsOf(result)).toEqual(["p-2", "p-1"]);
  });

  it("con un solo token mantiene el substring del nombre, sin anclaje", async () => {
    const { queries } = await scenarioWith(catalog());

    const result = await queries.search({ text: "und", counts: "exact" });

    expect(idsOf(result)).toEqual(["p-3"]);
    expect(result.total).toBe(1);
  });
});

describe("ArticleQueries: conteos y offset (S6, S7, L6)", () => {
  it("no cuenta por omisión y cuenta cuando se pide, conservando la página con offset", async () => {
    const { queries, repository } = await scenarioWith(catalog());
    const page = { offset: 1, limit: 2 };

    const defaulted = await queries.search({ page });
    const counted = await queries.search({ page, counts: "exact" });

    // El default no cuenta: las claves que nadie pidió no viajan (S7, L6).
    expect(defaulted).not.toHaveProperty("total");
    expect(defaulted).not.toHaveProperty("catalogTotal");
    expect(repository.filters[0]).toMatchObject({ counts: "none" });

    // Pedidos, la aplicación resuelve "exact" y el adaptador no aplica reglas
    // propias (S7, L6).
    expect(counted.total).toBe(4);
    expect(counted.catalogTotal).toBe(4);
    expect(counted.offset).toBe(1);
    expect(counted.limit).toBe(2);
    expect(idsOf(counted)).toEqual(["p-2", "p-1"]);
    expect(repository.filters[1]).toMatchObject({ counts: "exact" });
  });

  it("no manda las claves de conteo cuando se piden sin conteos", async () => {
    const { queries } = await scenarioWith(catalog());

    const result = await queries.search({
      text: "dis",
      counts: "none",
      page: { limit: 1 },
    });

    expect(idsOf(result)).toEqual(["p-2"]);
    expect(result).not.toHaveProperty("total");
    expect(result).not.toHaveProperty("catalogTotal");
  });
});

describe("ArticleQueries: cursor (S4, S5)", () => {
  it("emite un cursor opaco y sigue desde la última fila entregada", async () => {
    const { queries } = await scenarioWith(catalog());

    const first = await queries.search({ page: { limit: 2 } });

    expect(idsOf(first)).toEqual(["p-4", "p-2"]);
    expect(first.hasMore).toBe(true);
    expect(typeof first.nextCursor).toBe("string");

    const second = await queries.search({
      page: { limit: 2, cursor: first.nextCursor ?? "" },
    });

    // Ni repite ni saltea: el cursor es la posición, no un desplazamiento.
    expect(idsOf(second)).toEqual(["p-1", "p-3"]);
    expect(second.offset).toBe(0);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();
  });

  it("lleva el score en el cursor cuando la búsqueda tiene tokens", async () => {
    const { queries } = await scenarioWith([
      articleOf("p-1", "Disco A15"),
      articleOf("p-2", "Disco A15 azul"),
      articleOf("p-3", "Disco A15 negro"),
      articleOf("p-4", "Funda A15"),
    ]);

    const first = await queries.search({ text: "dis", page: { limit: 1 } });
    const second = await queries.search({
      text: "dis",
      page: { limit: 1, cursor: first.nextCursor ?? "" },
    });

    expect(idsOf(first)).toEqual(["p-1"]);
    expect(idsOf(second)).toEqual(["p-2"]);
    expect(second.hasMore).toBe(true);
  });

  it("no hay página siguiente cuando la ventana queda justa", async () => {
    const { queries } = await scenarioWith([
      articleOf("p-1", "Cable"),
      articleOf("p-2", "Disco"),
    ]);

    const result = await queries.search({ page: { limit: 2 } });

    expect(idsOf(result)).toEqual(["p-1", "p-2"]);
    expect(result.hasMore).toBe(false);
    expect(result.nextCursor).toBeNull();
  });

  it("rechaza un cursor que no se puede decodificar", async () => {
    const { queries, repository } = await scenarioWith(catalog());

    const rejection = await rejectionOf(() =>
      queries.search({ page: { cursor: "no-es-un-cursor" } }),
    );

    expect(rejection).toBeInstanceOf(InvalidCursorError);
    expect(rejection).toMatchObject({ code: "CURSOR_INVALID" });
    // El cursor se juzga antes de tocar el puerto.
    expect(repository.filters).toEqual([]);
  });

  it("rechaza un cursor de una búsqueda de otro tipo", async () => {
    const { queries } = await scenarioWith(catalog());
    const withoutText = await queries.search({ page: { limit: 1 } });
    // Dos tokens: es la búsqueda que ordena por coincidencias y por eso su cursor las lleva.
    const withText = await queries.search({
      text: "dis a15",
      page: { limit: 1 },
    });

    // Dos tokens también acá: con uno solo el cursor no lleva score y sería válido.
    const textOnPlain = await rejectionOf(() =>
      queries.search({
        text: "dis a15",
        page: { cursor: withoutText.nextCursor ?? "" },
      }),
    );
    const plainOnText = await rejectionOf(() =>
      queries.search({ page: { cursor: withText.nextCursor ?? "" } }),
    );

    expect(textOnPlain).toBeInstanceOf(InvalidCursorError);
    expect(textOnPlain).toMatchObject({ code: "CURSOR_INVALID" });
    expect(plainOnText).toBeInstanceOf(InvalidCursorError);
    expect(plainOnText).toMatchObject({ code: "CURSOR_INVALID" });
  });

  it("con un solo token el cursor no lleva coincidencias (S3 enmendada)", async () => {
    const { queries } = await scenarioWith(catalog());
    const single = await queries.search({ text: "dis", page: { limit: 1 } });

    // Un token vale lo mismo en todas las filas: el orden es el del nombre y el
    // cursor no lleva score, así que una búsqueda de dos tokens no lo acepta.
    const onTwoTokens = await rejectionOf(() =>
      queries.search({
        text: "dis a15",
        page: { cursor: single.nextCursor ?? "" },
      }),
    );

    expect(onTwoTokens).toBeInstanceOf(InvalidCursorError);

    // Y sigue sirviendo para continuar la búsqueda de la que salió.
    const next = await queries.search({
      text: "dis",
      page: { cursor: single.nextCursor ?? "", limit: 1 },
    });

    // Primera página con "dis": p-2 ("disco a02") por nombre; la siguiente es p-1.
    expect(idsOf(next)).toEqual(["p-1"]);
  });

  it("rechaza el cursor junto con un desplazamiento que lo contradice", async () => {
    const { queries } = await scenarioWith(catalog());
    const first = await queries.search({ page: { limit: 1 } });

    const rejection = await rejectionOf(() =>
      queries.search({
        page: { offset: 2, cursor: first.nextCursor ?? "" },
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidPageError);
    expect(rejection).toMatchObject({ code: "PAGE_INVALID" });
  });
});

/** El pedido con la forma pública, para que el tipo quede anotado en un lugar. */
const input: ArticleSearchInput = { text: "dis", counts: "none" };

describe("ArticleQueries: pedido público (S7)", () => {
  it("acepta counts none y no devuelve conteos", async () => {
    const { queries } = await scenarioWith(catalog());

    const result = await queries.search(input);

    expect(idsOf(result)).toEqual(["p-2", "p-1"]);
    expect(result).not.toHaveProperty("total");
  });
});
