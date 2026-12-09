import { describe, expect, it } from "vitest";

import CompatibilityCommands from "../../../../src/core/application/compatibility/compatibilityCommands.js";
import CompatibilityQueries from "../../../../src/core/application/compatibility/compatibilityQueries.js";
import ApplicationError from "../../../../src/core/application/shared/applicationError.js";
import Article from "../../../../src/core/domain/article/article.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import Category from "../../../../src/core/domain/category/category.js";
import type {
  CompatibilityEffect,
  CompatibilityValue,
} from "../../../../src/core/domain/compatibility/compatibility.js";
import { InvalidCompatibilityError } from "../../../../src/core/domain/compatibility/compatibilityErrors.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";
import InMemoryAttributeRepository from "../../../../src/infrastructure/inMemoryAttributeRepository.js";
import InMemoryCompatibilityRepository from "../../../../src/infrastructure/inMemoryCompatibilityRepository.js";

/** El motor armado con adaptadores reales: la consulta se prueba de punta a punta. */
interface Scenario {
  articles: InMemoryArticleRepository;
  compatibility: InMemoryCompatibilityRepository;
  commands: CompatibilityCommands;
  queries: CompatibilityQueries;
}

const scenario = async (): Promise<Scenario> => {
  const attributes = new InMemoryAttributeRepository();
  await attributes.save(new Attribute("at-marca", "Marca"));
  await attributes.save(new Attribute("at-modelo", "Modelo", true));

  const articles = new InMemoryArticleRepository();
  const compatibility = new InMemoryCompatibilityRepository();

  return {
    articles,
    compatibility,
    commands: new CompatibilityCommands(compatibility, articles, attributes),
    queries: new CompatibilityQueries(compatibility, articles),
  };
};

/** Un par del equipo o del objetivo: los casos hablan de atributo y valor. */
const pair = (attributeId: string, value: string): CompatibilityValue => ({
  attributeId,
  value,
});

/** Un artículo real del catálogo, con una variante base y sin ejes. */
const articleNamed = (id: string, name: string): Article =>
  new Article({
    id,
    name,
    category: new Category(`cat-${id}`, "Equipos"),
    attributes: [],
    variants: [{ id: `var-${id}`, name, sku: `SKU-${id}`, attributes: [] }],
  });

/** Guarda el artículo en el adaptador real y lo devuelve para declarar sobre él. */
const givenArticle = async (
  articles: InMemoryArticleRepository,
  id: string,
  name: string,
): Promise<string> => {
  await articles.insert(articleNamed(id, name));

  return id;
};

/** Declara un enunciado del artículo con ese efecto y ese objetivo. */
const declare = async (
  commands: CompatibilityCommands,
  articleId: string,
  effect: CompatibilityEffect,
  target: readonly CompatibilityValue[],
): Promise<void> => {
  await commands.declare({ articleId, effect, target });
};

/** Captura el rechazo: los casos distinguen el código del error, no el mensaje. */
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

/** Los ids de la página con su veredicto: el orden de salida es parte del contrato. */
const verdictsOf = (
  result: Awaited<ReturnType<CompatibilityQueries["search"]>>,
): readonly string[] =>
  result.items.map((item) => `${item.article.id}:${item.verdict}`);

describe("CompatibilityQueries.search", () => {
  it("devuelve los artículos que declararon, con su veredicto", async () => {
    const { articles, commands, queries } = await scenario();
    const fits = await givenArticle(articles, "art-1", "Pantalla A02");
    const excluded = await givenArticle(articles, "art-2", "Pantalla A10");
    await declare(commands, fits, "include", [pair("at-marca", "Samsung")]);
    await declare(commands, excluded, "exclude", [pair("at-marca", "Samsung")]);

    const result = await queries.search({
      values: [pair("at-marca", "Samsung")],
    });

    expect(verdictsOf(result)).toEqual(["art-1:included", "art-2:excluded"]);
    expect(result.items[0]?.article.name).toBe("Pantalla A02");
    expect(result.total).toBe(2);
  });

  it("no devuelve los artículos que no declararon nada", async () => {
    const { articles, queries } = await scenario();
    await givenArticle(articles, "art-1", "Funda genérica");

    const result = await queries.search({ values: [] });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });

  it("incluye el artículo que sirve para todos y excluye con un equipo concreto", async () => {
    const { articles, commands, queries } = await scenario();
    const pin = await givenArticle(articles, "art-1", "Pin de carga");
    const other = await givenArticle(articles, "art-2", "Pin de carga A02");
    await declare(commands, pin, "include", []);
    await declare(commands, pin, "exclude", [
      pair("at-marca", "Samsung"),
      pair("at-modelo", "A02"),
    ]);
    await declare(commands, other, "include", [
      pair("at-marca", "Samsung"),
      pair("at-modelo", "A02"),
    ]);

    const samsungA02 = await queries.search({
      values: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    });
    const samsungA54 = await queries.search({
      values: [pair("at-marca", "Samsung"), pair("at-modelo", "A54")],
    });

    expect(verdictsOf(samsungA02)).toEqual([
      "art-1:excluded",
      "art-2:included",
    ]);
    expect(verdictsOf(samsungA54)).toEqual(["art-1:included"]);
  });

  it("a igual especificidad gana el exclude, también a través de la consulta", async () => {
    const { articles, commands, queries } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    await declare(commands, articleId, "include", [
      pair("at-marca", "Samsung"),
    ]);
    await declare(commands, articleId, "exclude", [
      pair("at-marca", "Samsung"),
    ]);

    const result = await queries.search({
      values: [pair("at-marca", "Samsung")],
    });

    expect(verdictsOf(result)).toEqual(["art-1:excluded"]);
  });

  it("pagina la ventana ordenada por id y conserva el total del filtro", async () => {
    const { articles, commands, queries } = await scenario();
    for (const id of ["art-3", "art-1", "art-2"]) {
      const articleId = await givenArticle(articles, id, `Artículo ${id}`);
      await declare(commands, articleId, "include", []);
    }

    const first = await queries.search({
      values: [],
      page: { offset: 0, limit: 2 },
    });
    const second = await queries.search({
      values: [],
      page: { offset: 2, limit: 2 },
    });

    expect(verdictsOf(first)).toEqual(["art-1:included", "art-2:included"]);
    expect(first.total).toBe(3);
    expect(first.offset).toBe(0);
    expect(first.limit).toBe(2);
    expect(verdictsOf(second)).toEqual(["art-3:included"]);
    expect(second.total).toBe(3);
  });

  it("deja la ventana vacía con el total intacto cuando se pasa del final", async () => {
    const { articles, commands, queries } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    await declare(commands, articleId, "include", []);

    const result = await queries.search({
      values: [],
      page: { offset: 5 },
    });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(1);
  });

  it("rechaza una página inválida antes de leer", async () => {
    const { queries } = await scenario();

    const error = await rejectionOf(() =>
      queries.search({ values: [], page: { limit: 0 } }),
    );

    expect((error as ApplicationError).code).toBe("PAGE_INVALID");
  });

  it("rechaza un equipo que repite un atributo", async () => {
    const { queries } = await scenario();

    const error = await rejectionOf(() =>
      queries.search({
        values: [pair("at-marca", "Samsung"), pair("at-marca", "Xiaomi")],
      }),
    );

    expect(error).toBeInstanceOf(InvalidCompatibilityError);
    expect((error as ApplicationError).code).toBe("COMPATIBILITY_INVALID");
  });

  it("rechaza un equipo con un valor vacío", async () => {
    const { queries } = await scenario();

    const error = await rejectionOf(() =>
      queries.search({ values: [pair("at-marca", "  ")] }),
    );

    expect((error as ApplicationError).code).toBe("COMPATIBILITY_INVALID");
  });

  it("ignora el enunciado cuyo artículo ya no existe", async () => {
    const { articles, commands, queries } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    await declare(commands, articleId, "include", []);
    // Baja directa del artículo, sin limpiar sus enunciados: la consulta no puede
    // inventar un artículo que ya no está.
    await articles.remove(articleId);

    const result = await queries.search({ values: [] });

    expect(result.items).toEqual([]);
  });
});

describe("CompatibilityQueries.ofArticle", () => {
  it("devuelve los enunciados del artículo", async () => {
    const { articles, commands, queries } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    await declare(commands, articleId, "include", [
      pair("at-marca", "Samsung"),
    ]);
    await declare(commands, articleId, "exclude", []);

    const statements = await queries.ofArticle(articleId);

    expect(statements.map((statement) => statement.effect)).toEqual([
      "include",
      "exclude",
    ]);
  });

  it("devuelve una lista vacía si el artículo no declaró nada", async () => {
    const { queries } = await scenario();

    expect(await queries.ofArticle("art-9")).toEqual([]);
  });
});
