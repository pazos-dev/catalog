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
 * coincidencias, se pasan del tope de tokens y hasta llevan un comodín de `LIKE`.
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

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (result: ArticleSearchResult): readonly string[] =>
  result.items.map((item) => item.article.id);

/** Lo que las dos implementaciones tienen que contestar igual. */
const snapshotOf = (result: ArticleSearchResult) => ({
  ids: idsOf(result),
  total: result.total,
  catalogTotal: result.catalogTotal,
  offset: result.offset,
  limit: result.limit,
});

/** Los pedidos que barren el contrato: tokens, comodines y ventana. */
const requests: readonly ArticleSearchInput[] = [
  {},
  { text: "dis" },
  { text: "dis a15" },
  { text: "A15 DIS" },
  { text: "   " },
  { text: "100%" },
  { text: "zzz" },
  { page: { limit: 3 } },
  { text: "a15", page: { limit: 2 } },
];

describe("Contrato de la búsqueda: memoria y PostgreSQL contestan igual (S10)", () => {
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

  /**
   * Corre el mismo pedido en los dos adaptadores y exige la misma respuesta.
   *
   * La comparación es la regla: ids en orden y conteos salen iguales o el pedido
   * falla acá y no en cada suite por separado.
   */
  const both = async (input: ArticleSearchInput) => {
    const fromMemory = await memory.search(input);
    const fromPostgres = await postgres.search(input);

    expect(snapshotOf(fromPostgres)).toEqual(snapshotOf(fromMemory));

    return { fromMemory, fromPostgres };
  };

  it("entra el artículo si algún token aparece en el nombre (S2)", async () => {
    const { fromPostgres } = await both({ text: "cable a15" });

    // "cable hdmi" entra por el primer token y los A15 por el segundo: es un OR.
    expect(idsOf(fromPostgres)).toEqual(["p-4", "p-1", "p-5", "p-3", "p-8"]);
    // El total es el de todos los que entran por alguno, no el de la ventana.
    expect(fromPostgres.total).toBe(5);
    expect(fromPostgres.catalogTotal).toBe(seeds.length);
  });

  it("con un solo token busca el substring del nombre, sin anclarlo (S2)", async () => {
    const { fromPostgres } = await both({ text: "und" });

    expect(idsOf(fromPostgres)).toEqual(["p-3"]);
  });

  it("con dos tokens ordena por coincidencias y desempata por nombre y por id (S3)", async () => {
    const { fromPostgres } = await both({ text: "dis a15" });

    // Dos coincidencias primero; "Disco A15" y "DISCO a15" empatan en todo menos el id.
    expect(idsOf(fromPostgres)).toEqual(["p-1", "p-5", "p-2", "p-3", "p-8"]);
  });

  it("con un solo token ordena por nombre, sin reordenar por coincidencias (S3, L11)", async () => {
    const { fromPostgres } = await both({ text: "dis" });

    // Todo lo que entra por "dis" vale lo mismo: la página es la del nombre plegado.
    expect(idsOf(fromPostgres)).toEqual(["p-2", "p-1", "p-5"]);
  });

  it("sin texto ordena por nombre plegado y desempata por id (S3)", async () => {
    const { fromPostgres } = await both({});

    expect(idsOf(fromPostgres)).toEqual([
      "p-6",
      "p-7",
      "p-4",
      "p-2",
      "p-1",
      "p-5",
      "p-3",
      "p-8",
    ]);
  });

  it("un texto en blanco es una búsqueda sin texto, no un token vacío (S1)", async () => {
    const blank = await both({ text: "   " });
    const without = await both({});

    expect(snapshotOf(blank.fromPostgres)).toEqual(
      snapshotOf(without.fromPostgres),
    );
    expect(blank.fromPostgres.total).toBe(seeds.length);
  });

  it("deduplica los tokens: repetir uno no cambia la página (S1)", async () => {
    const repeated = await both({ text: "DIS dis Dis" });
    const once = await both({ text: "dis" });

    expect(snapshotOf(repeated.fromPostgres)).toEqual(
      snapshotOf(once.fromPostgres),
    );
  });

  it("ignora los tokens que pasan del tope de ocho (S1)", async () => {
    // "cable" es el noveno: si se mirara, "cable hdmi" entraría.
    const { fromPostgres } = await both({
      text: "t1 t2 t3 t4 t5 t6 t7 t8 cable",
    });

    expect(idsOf(fromPostgres)).toEqual([]);
    expect(fromPostgres.total).toBe(0);
  });

  it("trata los comodines del LIKE como texto literal en los dos adaptadores (S2)", async () => {
    const percent = await both({ text: "%" });
    const underscore = await both({ text: "_" });

    // Sin escapar, "%" sería "cualquier cosa" y traería el catálogo entero.
    expect(idsOf(percent.fromPostgres)).toEqual(["p-6"]);
    expect(percent.fromPostgres.total).toBe(1);
    // Y "_" sería "cualquier carácter": todos los nombres lo tendrían.
    expect(idsOf(underscore.fromPostgres)).toEqual([]);
    expect(underscore.fromPostgres.total).toBe(0);
  });

  for (const [index, request] of requests.entries()) {
    it(`contesta igual el pedido ${index + 1}: ${JSON.stringify(request)}`, async () => {
      await both(request);
    });
  }
});
