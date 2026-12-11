import { describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import {
  decodeArticleCursor,
  type ArticleCursor,
} from "../../src/core/domain/article/articleCursor.js";
import type { ArticlePage } from "../../src/core/domain/article/articleQuery.js";
import Category from "../../src/core/domain/category/category.js";
import InMemoryArticleRepository from "../../src/infrastructure/inMemoryArticleRepository.js";

/** La categoría de los artículos de prueba: acá no se usan sus atributos. */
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

/** Guarda los artículos dados y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  seeds: readonly (readonly [string, string])[],
): Promise<InMemoryArticleRepository> => {
  const repository = new InMemoryArticleRepository();

  for (const [id, name] of seeds) {
    await repository.insert(articleOf(id, name));
  }

  return repository;
};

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

/** Las tres búsquedas del catálogo de prueba: dos tokens, uno y ninguno. */
const seeds = [
  ["p-1", "Disco A15"],
  ["p-2", "Disco A02"],
  ["p-3", "Funda A15"],
] as const;

describe("InMemoryArticleRepository: búsqueda por tokens (S1-S3)", () => {
  it("entra el artículo si algún token aparece en el nombre", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({
      text: "dis a15",
      offset: 0,
      limit: 20,
    });

    expect(idsOf(page)).toEqual(["p-1", "p-2", "p-3"]);
  });

  it("ordena por cantidad de coincidencias y después por nombre y por id", async () => {
    const repository = await repositoryWith([
      ["p-1", "Funda A15"],
      ["p-2", "Disco A15"],
      ["p-3", "Cable"],
      ["p-4", "disco a15"],
    ]);

    const page = await repository.search({
      text: "dis a15",
      offset: 0,
      limit: 20,
    });

    // Dos coincidencias primero (score 2), empatadas por nombre y desempatadas por id;
    // al final "funda a15" con una; "cable" no entra.
    expect(idsOf(page)).toEqual(["p-2", "p-4", "p-1"]);
  });

  it("con un solo token busca el substring del nombre, sin anclarlo", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({
      text: "und",
      offset: 0,
      limit: 20,
    });

    expect(idsOf(page)).toEqual(["p-3"]);
  });

  it("trata los comodines del texto como texto literal", async () => {
    const repository = await repositoryWith([
      ["p-1", "100% algodón"],
      ["p-2", "1000 algodón"],
    ]);

    const page = await repository.search({
      text: "100%",
      offset: 0,
      limit: 20,
    });

    expect(idsOf(page)).toEqual(["p-1"]);
  });

  it("sin texto ordena por nombre plegado y desempata por id", async () => {
    const repository = await repositoryWith([
      ["p-b", "Bebida"],
      ["p-a", "Bebida"],
      ["p-c", "Aceite"],
    ]);

    const page = await repository.search({ offset: 0, limit: 20 });

    expect(idsOf(page)).toEqual(["p-c", "p-a", "p-b"]);
  });
});

describe("InMemoryArticleRepository: cursor keyset (S4, S5)", () => {
  it("emite el cursor de la última fila entregada y sigue desde ahí", async () => {
    const repository = await repositoryWith(seeds);

    const first = await repository.search({ offset: 0, limit: 2 });

    expect(idsOf(first)).toEqual(["p-2", "p-1"]);
    expect(first.nextCursor).not.toBeNull();

    const second = await repository.search({
      offset: 0,
      limit: 2,
      cursor: cursorOf(first),
    });

    // Ni repite ni saltea: sigue después de la última entregada.
    expect(idsOf(second)).toEqual(["p-3"]);
    expect(second.nextCursor).toBeNull();
  });

  it("con tokens lleva el score en el cursor y no repite las coincidencias empatadas", async () => {
    const repository = await repositoryWith([
      ["p-1", "Disco A15"],
      ["p-2", "Disco A15 azul"],
      ["p-3", "Disco A15 negro"],
      ["p-4", "Disco A02"],
    ]);
    const text = "dis a15";

    const first = await repository.search({ text, offset: 0, limit: 2 });
    const second = await repository.search({
      text,
      offset: 0,
      limit: 2,
      cursor: cursorOf(first),
    });

    expect(idsOf(first)).toEqual(["p-1", "p-2"]);
    expect(idsOf(second)).toEqual(["p-3", "p-4"]);
    // El cursor lleva el score del artículo: con tokens nunca es nulo (S4). Si no lo
    // llevara, "disco a02" (una coincidencia) quedaría atrás de "disco a15 azul".
    expect(cursorOf(first).matchScore).toBe(2);
    expect(second.nextCursor).toBeNull();
  });

  it("no emite cursor cuando la página no deja nada atrás", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({ offset: 0, limit: 20 });

    expect(page.nextCursor).toBeNull();
  });
});

describe("InMemoryArticleRepository: conteos optativos (S7)", () => {
  it("cuenta por omisión: exact es el default que no rompe al consumidor", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({ offset: 0, limit: 2 });

    expect(page.total).toBe(3);
    expect(page.catalogTotal).toBe(3);
    expect(page.items).toHaveLength(2);
  });

  it("no manda las claves de conteo cuando se piden sin conteos", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({
      text: "dis",
      offset: 0,
      limit: 2,
      counts: "none",
    });

    expect(idsOf(page)).toEqual(["p-2", "p-1"]);
    expect(page).not.toHaveProperty("total");
    expect(page).not.toHaveProperty("catalogTotal");
  });
});
