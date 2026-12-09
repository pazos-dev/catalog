import { describe, expect, it } from "vitest";

import { ArticleNotFoundError } from "../../../../src/core/application/article/articleErrors.js";
import CompatibilityCommands from "../../../../src/core/application/compatibility/compatibilityCommands.js";
import {
  CompatibilityAlreadyExistsError,
  CompatibilityAttributeNotFoundError,
  CompatibilityNotFoundError,
} from "../../../../src/core/application/compatibility/compatibilityErrors.js";
import ApplicationError from "../../../../src/core/application/shared/applicationError.js";
import Article from "../../../../src/core/domain/article/article.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import type AttributeRepository from "../../../../src/core/domain/attribute/attributeRepository.js";
import Category from "../../../../src/core/domain/category/category.js";
import type { CompatibilityValue } from "../../../../src/core/domain/compatibility/compatibility.js";
import { InvalidCompatibilityError } from "../../../../src/core/domain/compatibility/compatibilityErrors.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";
import InMemoryAttributeRepository from "../../../../src/infrastructure/inMemoryAttributeRepository.js";
import InMemoryCompatibilityRepository from "../../../../src/infrastructure/inMemoryCompatibilityRepository.js";

/** Los adaptadores reales del motor, con los dos atributos que usan los casos. */
interface Scenario {
  compatibility: InMemoryCompatibilityRepository;
  articles: InMemoryArticleRepository;
  attributes: InMemoryAttributeRepository;
  commands: CompatibilityCommands;
}

const scenario = async (): Promise<Scenario> => {
  const attributes = new InMemoryAttributeRepository();
  await attributes.save(new Attribute("at-marca", "Marca"));
  await attributes.save(new Attribute("at-modelo", "Modelo", true));

  const articles = new InMemoryArticleRepository();
  const compatibility = new InMemoryCompatibilityRepository();

  return {
    compatibility,
    articles,
    attributes,
    commands: new CompatibilityCommands(compatibility, articles, attributes),
  };
};

/** Un par del objetivo: los casos hablan de atributo y valor, no de posiciones. */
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

/** Captura el rechazo: hay reglas que exigen distinguir un código de otro. */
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
 * Cuenta las lecturas del puerto de atributos y delega en el adaptador real.
 *
 * La optimización es parte del contrato: un objetivo vacío no lee el puerto.
 */
class CountingAttributeRepository implements AttributeRepository {
  private readonly _inner: InMemoryAttributeRepository;
  private _findAllCalls = 0;
  private _findByIdCalls = 0;

  constructor(inner: InMemoryAttributeRepository) {
    this._inner = inner;
  }

  get findAllCalls(): number {
    return this._findAllCalls;
  }

  get findByIdCalls(): number {
    return this._findByIdCalls;
  }

  async findById(id: string): Promise<Attribute | null> {
    this._findByIdCalls += 1;

    return this._inner.findById(id);
  }

  async findAll(): Promise<readonly Attribute[]> {
    this._findAllCalls += 1;

    return this._inner.findAll();
  }

  async save(attribute: Attribute): Promise<void> {
    await this._inner.save(attribute);
  }

  async remove(id: string): Promise<void> {
    await this._inner.remove(id);
  }
}

describe("CompatibilityCommands.declare", () => {
  it("guarda el enunciado con su objetivo compuesto", async () => {
    const { articles, commands, compatibility } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");

    const declared = await commands.declare({
      articleId,
      effect: "include",
      target: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    });

    expect(await compatibility.findById(declared.id)).toBe(declared);
    expect(declared.articleId).toBe("art-1");
    expect(declared.effect).toBe("include");
    expect(declared.target).toEqual([
      pair("at-marca", "Samsung"),
      pair("at-modelo", "A02"),
    ]);
  });

  it("acepta un objetivo vacío: sirve para todos", async () => {
    const { articles, commands } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pin de carga");

    const declared = await commands.declare({
      articleId,
      effect: "include",
      target: [],
    });

    expect(declared.specificity).toBe(0);
  });

  it("rechaza el alta si el artículo no existe", async () => {
    const { commands } = await scenario();

    const error = await rejectionOf(() =>
      commands.declare({
        articleId: "art-9",
        effect: "include",
        target: [pair("at-marca", "Samsung")],
      }),
    );

    expect(error).toBeInstanceOf(ArticleNotFoundError);
    expect((error as ApplicationError).code).toBe("ARTICLE_NOT_FOUND");
  });

  it("rechaza el alta si un atributo del objetivo no existe", async () => {
    const { articles, commands } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");

    const error = await rejectionOf(() =>
      commands.declare({
        articleId,
        effect: "include",
        target: [pair("at-inexistente", "Samsung")],
      }),
    );

    expect(error).toBeInstanceOf(CompatibilityAttributeNotFoundError);
    expect((error as ApplicationError).code).toBe("ATTRIBUTE_NOT_FOUND");
  });

  it("no lee el puerto de atributos cuando el objetivo es vacío", async () => {
    const { articles } = await scenario();
    const attributes = new CountingAttributeRepository(
      new InMemoryAttributeRepository(),
    );
    const compatibility = new InMemoryCompatibilityRepository();
    const commands = new CompatibilityCommands(
      compatibility,
      articles,
      attributes,
    );
    const articleId = await givenArticle(articles, "art-1", "Pin de carga");

    await commands.declare({ articleId, effect: "include", target: [] });

    expect(attributes.findAllCalls).toBe(0);
    expect(attributes.findByIdCalls).toBe(0);
  });

  it("lee el puerto de atributos una sola vez, sin importar los pares", async () => {
    const { articles, attributes: inner } = await scenario();
    const attributes = new CountingAttributeRepository(inner);
    const commands = new CompatibilityCommands(
      new InMemoryCompatibilityRepository(),
      articles,
      attributes,
    );
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");

    await commands.declare({
      articleId,
      effect: "include",
      target: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    });

    expect(attributes.findAllCalls).toBe(1);
    expect(attributes.findByIdCalls).toBe(0);
  });

  it("rechaza el mismo enunciado declarado dos veces", async () => {
    const { articles, commands } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    const input = {
      articleId,
      effect: "include" as const,
      target: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    };
    await commands.declare(input);

    const error = await rejectionOf(() => commands.declare(input));

    expect(error).toBeInstanceOf(CompatibilityAlreadyExistsError);
    expect((error as ApplicationError).code).toBe(
      "COMPATIBILITY_ALREADY_EXISTS",
    );
  });

  it("considera duplicado el mismo objetivo escrito en otro orden o con otro plegado", async () => {
    const { articles, commands } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    await commands.declare({
      articleId,
      effect: "include",
      target: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    });

    const error = await rejectionOf(() =>
      commands.declare({
        articleId,
        effect: "include",
        target: [pair("at-modelo", " a02"), pair("at-marca", "SAMSUNG")],
      }),
    );

    expect((error as ApplicationError).code).toBe(
      "COMPATIBILITY_ALREADY_EXISTS",
    );
  });

  it("acepta el mismo objetivo con el efecto contrario", async () => {
    const { articles, commands } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    const target = [pair("at-marca", "Samsung")];
    await commands.declare({ articleId, effect: "include", target });

    const excluded = await commands.declare({
      articleId,
      effect: "exclude",
      target,
    });

    expect(excluded.effect).toBe("exclude");
  });

  it("no guarda nada cuando el objetivo es inválido", async () => {
    const { articles, commands, compatibility } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");

    await expect(
      commands.declare({
        articleId,
        effect: "include",
        target: [pair("at-marca", "")],
      }),
    ).rejects.toBeInstanceOf(InvalidCompatibilityError);

    expect(await compatibility.findByArticleId(articleId)).toEqual([]);
  });
});

describe("CompatibilityCommands.remove", () => {
  it("quita el enunciado declarado", async () => {
    const { articles, commands, compatibility } = await scenario();
    const articleId = await givenArticle(articles, "art-1", "Pantalla A02");
    const declared = await commands.declare({
      articleId,
      effect: "include",
      target: [pair("at-marca", "Samsung")],
    });

    await commands.remove(declared.id);

    expect(await compatibility.findById(declared.id)).toBeNull();
  });

  it("rechaza quitar un enunciado que no existe", async () => {
    const { commands } = await scenario();

    const error = await rejectionOf(() => commands.remove("com-9"));

    expect(error).toBeInstanceOf(CompatibilityNotFoundError);
    expect((error as ApplicationError).code).toBe("COMPATIBILITY_NOT_FOUND");
  });
});

describe("CompatibilityCommands.removeForArticle", () => {
  it("quita los enunciados del artículo sin tocar los de otro", async () => {
    const { articles, commands, compatibility } = await scenario();
    const first = await givenArticle(articles, "art-1", "Pantalla A02");
    const second = await givenArticle(articles, "art-2", "Pin de carga");
    await commands.declare({
      articleId: first,
      effect: "include",
      target: [pair("at-marca", "Samsung")],
    });
    await commands.declare({
      articleId: first,
      effect: "include",
      target: [],
    });
    const kept = await commands.declare({
      articleId: second,
      effect: "include",
      target: [],
    });

    await commands.removeForArticle(first);

    expect(await compatibility.findByArticleId(first)).toEqual([]);
    expect(await compatibility.findById(kept.id)).toBe(kept);
  });

  it("no falla si el artículo no declaró nada", async () => {
    const { commands } = await scenario();

    await expect(commands.removeForArticle("art-9")).resolves.toBeUndefined();
  });
});
