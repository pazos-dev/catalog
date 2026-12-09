import { describe, expect, it } from "vitest";

import ArticleCommands, {
  type CreateArticleInput,
} from "../../../../src/core/application/article/articleCommands.js";
import Article, {
  type ArticleData,
} from "../../../../src/core/domain/article/article.js";
import type { ArticleVariantData } from "../../../../src/core/domain/article/articleVariant.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import Category from "../../../../src/core/domain/category/category.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";
import InMemoryAttributeRepository from "../../../../src/infrastructure/inMemoryAttributeRepository.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";

const MARCA = new Attribute("a-marca", "Marca");
const COLOR = new Attribute("a-color", "Color", true);
const TALLE = new Attribute("a-talle", "Talle", true);
const FIJA = new Category("cat-fija", "Fijas", ["a-marca"]);
const VACIA = new Category("cat-vacia", "Vacías", []);
const CON_EJES = new Category("cat-ejes", "Ejes", ["a-marca", "a-talle"]);

const base = (): ArticleVariantData[] => [
  { id: "v-base", name: "Base", sku: "SKU-BASE", attributes: [] },
];

/** La revisión guardada del artículo: la actualización la exige (S4). */
const revisionOf = async (
  articles: InMemoryArticleRepository,
  articleId: string,
): Promise<number> => {
  const state = await articles.stateOf(articleId);

  if (state === null) {
    throw new Error(`no existe el artículo ${articleId}`);
  }

  return state.revision;
};

const scenario = async () => {
  const attributes = new InMemoryAttributeRepository();
  const categories = new InMemoryCategoryRepository();
  const articles = new InMemoryArticleRepository();

  await attributes.save(MARCA);
  await attributes.save(COLOR);
  await attributes.save(TALLE);
  await categories.save(FIJA);
  await categories.save(VACIA);
  await categories.save(CON_EJES);

  return {
    articles,
    commands: new ArticleCommands(articles, categories, attributes),
  };
};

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

describe("Article: contrato de variantes", () => {
  it("ignora un type informado en la entrada del dominio", () => {
    const data = {
      id: "p-1",
      name: "Base",
      category: FIJA,
      attributes: [MARCA],
      values: [{ attributeId: "a-marca", value: "M" }],
      variants: base(),
      type: "variable",
    } as unknown as ArticleData;

    expect(new Article(data).type).toBe("simple");
  });

  it("ignora un type informado en el alta del motor", async () => {
    const { commands } = await scenario();
    const input = {
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-1", values: [{ attribute: "Talle", value: "M" }] },
      ],
      type: "simple",
    } as unknown as CreateArticleInput;

    expect((await commands.create(input)).type).toBe("variable");
  });

  it("genera el sku de una variante informada sin sku", async () => {
    const { commands } = await scenario();

    const article = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [{ values: [{ attribute: "Talle", value: "M" }] }],
    });

    const [variant] = article.variants;

    expect(variant?.sku).not.toBe("");
    expect(variant?.name).toBe("Remera");
  });

  it("el artículo creado no tiene sku propio", async () => {
    const { commands } = await scenario();

    const article = await commands.create({
      name: "Base",
      categoryId: "cat-vacia",
    });

    expect("sku" in article).toBe(false);
    expect(article.variants[0]?.sku).not.toBe("");
  });

  it("libera los sku de las variantes reemplazadas", async () => {
    const { articles, commands } = await scenario();
    const created = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    const replaced = await commands.update(
      created.id,
      {
        variants: [
          { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
        ],
      },
      { expectedRevision: await revisionOf(articles, created.id) },
    );

    expect(replaced.variants.map((variant) => variant.sku)).toEqual(["SKU-L"]);
    expect(await articles.findByVariantSku("SKU-M")).toBeNull();
    expect((await articles.findByVariantSku("SKU-L"))?.id).toBe(created.id);
  });

  it("libera el sku al eliminar y deja reusarlo", async () => {
    const { articles, commands } = await scenario();
    const created = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-LIBRE", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    await commands.remove(created.id);

    expect(await articles.findByVariantSku("SKU-LIBRE")).toBeNull();

    const again = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-LIBRE", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    expect(again.variants[0]?.sku).toBe("SKU-LIBRE");
  });

  it("un rechazo por sku repetido deja el catálogo intacto", async () => {
    const { articles, commands } = await scenario();
    const first = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-UNICO", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    const rejection = await rejectionOf(() =>
      commands.create({
        name: "Otra",
        categoryId: "cat-ejes",
        values: [{ attribute: "Marca", value: "Adidas" }],
        variants: [
          { sku: "SKU-UNICO", values: [{ attribute: "Talle", value: "L" }] },
        ],
      }),
    );

    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect((await articles.findByVariantSku("SKU-UNICO"))?.id).toBe(first.id);
    expect((await articles.search({ offset: 0, limit: 20 })).catalogTotal).toBe(
      1,
    );
  });

  it("una lista vacía de variantes en la actualización es ARTICLE_INVALID", async () => {
    const { articles, commands } = await scenario();
    const created = await commands.create({
      name: "Remera",
      categoryId: "cat-ejes",
      values: [{ attribute: "Marca", value: "Nike" }],
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    const rejection = await rejectionOf(() =>
      commands.update(created.id, { variants: [] }, { expectedRevision: 1 }),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
  });

  it("un artículo simple admite hoy más de una variante", async () => {
    const { commands } = await scenario();

    const article = await commands.create({
      name: "Genérico",
      categoryId: "cat-vacia",
      variants: [{ sku: "SKU-A" }, { sku: "SKU-B" }],
    });

    expect(article.type).toBe("simple");
    expect(article.variants.map((variant) => variant.sku)).toEqual([
      "SKU-A",
      "SKU-B",
    ]);
  });
});
