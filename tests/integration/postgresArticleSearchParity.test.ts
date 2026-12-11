import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import ArticleQueries from "../../src/core/application/article/articleQueries.js";
import type {
  ArticleSearchInput,
  ArticleSearchResult,
} from "../../src/core/application/article/index.js";
import { InvalidCursorError } from "../../src/core/application/shared/invalidCursorError.js";
import Article from "../../src/core/domain/article/article.js";
import {
  decodeArticleCursor,
  type ArticleCursor,
} from "../../src/core/domain/article/articleCursor.js";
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
  // Ausentes cuando nadie los pidió: la ausencia también es parte del contrato (S7).
  ...(result.total === undefined ? {} : { total: result.total }),
  ...(result.catalogTotal === undefined
    ? {}
    : { catalogTotal: result.catalogTotal }),
  offset: result.offset,
  limit: result.limit,
  hasMore: result.hasMore,
  // El cursor lo emite el motor: los dos adaptadores tienen que dar el mismo string.
  nextCursor: result.nextCursor,
});

/** El cursor que emitió el motor, ya decodificado para mirar su posición (S4). */
const cursorOf = (result: ArticleSearchResult): ArticleCursor => {
  if (result.nextCursor === null) {
    throw new Error("se esperaba un cursor de página siguiente");
  }

  const cursor = decodeArticleCursor(result.nextCursor);

  if (cursor === null) {
    throw new Error("el motor emitió un cursor que no se puede decodificar");
  }

  return cursor;
};

/** Captura el rechazo: la regla del cursor se distingue por clase. */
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

/** Recorre todas las páginas con el cursor, como lo haría el llamador (S4, S5). */
const pagesOf = async (
  queries: ArticleQueries,
  text: string | undefined,
  limit: number,
): Promise<ArticleSearchResult[]> => {
  const pages: ArticleSearchResult[] = [];
  let cursor: string | undefined;

  for (let page = 0; page <= seeds.length; page += 1) {
    const result = await queries.search({
      ...(text === undefined ? {} : { text }),
      page: {
        limit,
        ...(cursor === undefined ? {} : { cursor }),
      },
    });

    pages.push(result);

    if (result.nextCursor === null) {
      return pages;
    }

    cursor = result.nextCursor;
  }

  throw new Error("la paginación no terminó: el cursor no cierra");
};

/** Los pedidos que barren el contrato: tokens, comodines, conteos y ventana. */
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

describe("Contrato de la búsqueda: memoria y PostgreSQL contestan igual (S10)", () => {
  let harness: PostgresHarness;
  let inMemory: InMemoryArticleRepository;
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

    inMemory = new InMemoryArticleRepository();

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
   * La comparación es la regla: ids en orden, conteos, ventana, `hasMore` y el cursor
   * opaco salen iguales o el pedido falla acá y no en cada suite por separado.
   */
  const both = async (input: ArticleSearchInput) => {
    const fromMemory = await memory.search(input);
    const fromPostgres = await postgres.search(input);

    expect(snapshotOf(fromPostgres)).toEqual(snapshotOf(fromMemory));

    return { fromMemory, fromPostgres };
  };

  it("entra el artículo si algún token aparece en el nombre (S2)", async () => {
    const { fromPostgres } = await both({ text: "cable a15", counts: "exact" });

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
    const blank = await both({ text: "   ", counts: "exact" });
    const without = await both({ counts: "exact" });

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
      counts: "exact",
    });

    expect(idsOf(fromPostgres)).toEqual([]);
    expect(fromPostgres.total).toBe(0);
  });

  it("trata los comodines del LIKE como texto literal en los dos adaptadores (S2)", async () => {
    const percent = await both({ text: "%", counts: "exact" });
    const underscore = await both({ text: "_", counts: "exact" });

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

  it("con un solo token el cursor no lleva coincidencias y sigue por nombre (S3, S4)", async () => {
    const { fromMemory, fromPostgres } = await both({
      text: "a15",
      page: { limit: 2 },
    });

    expect(idsOf(fromPostgres)).toEqual(["p-1", "p-5"]);
    // Con un token el score es constante: el cursor no lo lleva (S3 enmendada).
    expect(cursorOf(fromPostgres).matchScore).toBeNull();

    const next = await both({
      text: "a15",
      page: { limit: 2, cursor: fromMemory.nextCursor ?? "" },
    });

    expect(idsOf(next.fromPostgres)).toEqual(["p-3", "p-8"]);
    expect(next.fromPostgres.nextCursor).toBeNull();
    expect(next.fromPostgres.hasMore).toBe(false);
  });

  it("pagina con el cursor keyset sin repetir ni saltear y con el score en el cursor (S4, S5)", async () => {
    const fromMemory = await pagesOf(memory, "dis a15", 2);
    const fromPostgres = await pagesOf(postgres, "dis a15", 2);

    expect(fromPostgres.map(snapshotOf)).toEqual(fromMemory.map(snapshotOf));
    expect(fromPostgres.map(idsOf)).toEqual([
      ["p-1", "p-5"],
      ["p-2", "p-3"],
      ["p-8"],
    ]);
    expect(fromMemory.map(idsOf)).toEqual(fromPostgres.map(idsOf));
    // El cursor lleva la posición de la última fila entregada, score incluido (S4).
    const cursors = fromPostgres.slice(0, -1).map(cursorOf);

    expect(cursors.map((cursor) => cursor.matchScore)).toEqual([2, 1]);
    expect(fromMemory.slice(0, -1).map(cursorOf)).toEqual(cursors);
    // La última página no emite cursor (S5).
    expect(fromPostgres.map((page) => page.hasMore)).toEqual([
      true,
      true,
      false,
    ]);
    expect(fromMemory.map((page) => page.hasMore)).toEqual(
      fromPostgres.map((page) => page.hasMore),
    );
  });

  it("sin tokens pagina con el cursor por nombre e id (S4, S5)", async () => {
    const fromMemory = await pagesOf(memory, undefined, 5);
    const fromPostgres = await pagesOf(postgres, undefined, 5);

    expect(fromPostgres.map(snapshotOf)).toEqual(fromMemory.map(snapshotOf));
    expect(fromPostgres.map(idsOf)).toEqual([
      ["p-6", "p-7", "p-4", "p-2", "p-1"],
      ["p-5", "p-3", "p-8"],
    ]);
    expect(fromMemory.map(idsOf)).toEqual(fromPostgres.map(idsOf));
    // Sin tokens el cursor es la posición en el nombre: no hay score que llevar (S4).
    const cursors = fromPostgres.slice(0, -1).map(cursorOf);

    expect(cursors.map((cursor) => cursor.matchScore)).toEqual([null]);
    expect(fromMemory.slice(0, -1).map(cursorOf)).toEqual(cursors);
    expect(fromPostgres.map((page) => page.hasMore)).toEqual([true, false]);
  });

  it("no emite cursor cuando la página no deja nada atrás (S5)", async () => {
    const { fromMemory, fromPostgres } = await both({
      text: "dis a15",
      page: { limit: 5 },
    });

    for (const result of [fromMemory, fromPostgres]) {
      expect(result.nextCursor).toBeNull();
      expect(result.hasMore).toBe(false);
    }
  });

  it("el desplazamiento sigue paginando igual en los dos adaptadores (S6)", async () => {
    const { fromMemory, fromPostgres } = await both({
      page: { offset: 5, limit: 2 },
    });

    // El camino viejo no se rompe: la página es la del orden por nombre (S6).
    expect(idsOf(fromPostgres)).toEqual(["p-5", "p-3"]);
    expect(fromPostgres.offset).toBe(5);
    expect(fromMemory.nextCursor).toBe(fromPostgres.nextCursor);
  });

  it("rechaza el cursor de la otra búsqueda en los dos adaptadores (S11)", async () => {
    // Cada adaptador emite los tres cursores y cada uno se prueba donde no va.
    const mismatches: (readonly [ArticleQueries, ArticleSearchInput])[] = [];

    for (const queries of [memory, postgres]) {
      const scored = await queries.search({
        text: "dis a15",
        page: { limit: 2 },
      });
      const plain = await queries.search({ page: { limit: 2 } });
      const single = await queries.search({ text: "a15", page: { limit: 2 } });

      // Dos tokens ordenan por coincidencias; ni uno ni ninguno las llevan (S3).
      expect(
        [scored, plain, single].map((page) => cursorOf(page).matchScore),
      ).toEqual([2, null, null]);

      mismatches.push(
        // Un cursor sin score no continúa una búsqueda que ordena por coincidencias.
        [
          queries,
          { text: "dis a15", page: { cursor: plain.nextCursor ?? "" } },
        ],
        [queries, { text: "a15", page: { cursor: scored.nextCursor ?? "" } }],
        // Y uno con score no continúa una búsqueda que no las lleva.
        [queries, { page: { cursor: scored.nextCursor ?? "" } }],
        [
          queries,
          { text: "dis a15", page: { cursor: single.nextCursor ?? "" } },
        ],
      );
    }

    for (const [queries, input] of mismatches) {
      const rejection = await rejectionOf(() => queries.search(input));

      expect(rejection).toBeInstanceOf(InvalidCursorError);
    }
  });

  it("el cursor sigue igual aunque el artículo al que apunta ya no esté", async () => {
    const first = await both({ text: "dis a15", page: { limit: 2 } });
    const cursor = cursorOf(first.fromPostgres);

    // El cursor apunta a la última fila entregada, que sale del catálogo.
    expect(cursor.id).toBe("p-5");

    await inMemory.remove("p-5");
    await harness.articles.remove("p-5");

    const next = await both({
      text: "dis a15",
      page: { limit: 2, cursor: first.fromMemory.nextCursor ?? "" },
    });

    // La posición no se busca en la tabla: la continuación sigue en el mismo lugar.
    expect(idsOf(next.fromPostgres)).toEqual(["p-2", "p-3"]);
  });

  it("por omisión no cuenta y con counts exact cuenta igual en los dos (S7)", async () => {
    const defaulted = await both({ text: "dis a15" });

    for (const result of [defaulted.fromMemory, defaulted.fromPostgres]) {
      expect(result).not.toHaveProperty("total");
      expect(result).not.toHaveProperty("catalogTotal");
    }

    const counted = await both({ text: "dis a15", counts: "exact" });

    for (const result of [counted.fromMemory, counted.fromPostgres]) {
      expect(result.total).toBe(5);
      expect(result.catalogTotal).toBe(seeds.length);
    }
  });
});
