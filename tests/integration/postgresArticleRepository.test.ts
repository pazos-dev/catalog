import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

const brand = new Attribute("a-marca", "Marca");
const size = new Attribute("a-talle", "Talle", true);
const clothing = new Category("cat-ropa", "Ropa", ["a-marca", "a-talle"]);
const phones = new Category("cat-cel", "Celulares", ["a-marca"]);

/** Un artículo con dos variantes, para mirar el orden de las listas. */
const shirt = (name = "Remera"): Article =>
  new Article({
    id: "p-1",
    name,
    category: clothing,
    attributes: [brand, size],
    values: [{ attributeId: "a-marca", value: "Nike" }],
    variants: [
      {
        id: "v-1",
        name: "Remera S",
        sku: "REM-S",
        attributes: [{ attributeId: "a-talle", value: "S" }],
      },
      {
        id: "v-2",
        name: "Remera M",
        sku: "REM-M",
        attributes: [{ attributeId: "a-talle", value: "M" }],
      },
    ],
  });

/** Un artículo simple: una sola variante, sin atributos que abran variantes. */
const phone = (id: string, name: string, sku: string): Article =>
  new Article({
    id,
    name,
    category: phones,
    attributes: [brand],
    values: [{ attributeId: "a-marca", value: "Apple" }],
    variants: [{ id: `v-${id}`, name, sku, attributes: [] }],
  });

/** El código del rechazo, para juzgar por `code` y no por tipo. */
const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code ?? "SIN_CODIGO";
  }

  return "SIN_RECHAZO";
};

describe("PostgresArticleRepository", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("articles");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.attributes.save(brand);
    await harness.attributes.save(size);
    await harness.categories.save(clothing);
    await harness.categories.save(phones);
  });

  it("guarda el artículo y lo encuentra con sus listas en orden", async () => {
    await harness.articles.insert(shirt());

    const found = await harness.articles.findById("p-1");

    expect(found?.name).toBe("Remera");
    expect(found?.type).toBe("variable");
    expect(found?.categoryId).toBe("cat-ropa");
    expect(found?.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(found?.variants.map((variant) => variant.id)).toEqual([
      "v-1",
      "v-2",
    ]);
    expect(found?.variants.map((variant) => variant.sku)).toEqual([
      "REM-S",
      "REM-M",
    ]);
    expect(found?.variants[0]?.attributes).toEqual([
      { attributeId: "a-talle", value: "S" },
    ]);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await harness.articles.findById("p-1")).toBeNull();
  });

  it("stateOf devuelve la revisión 1 después del alta", async () => {
    await harness.articles.insert(shirt());

    expect((await harness.articles.stateOf("p-1"))?.revision).toBe(1);
  });

  it("actualiza con la revisión esperada y deja la siguiente", async () => {
    await harness.articles.insert(shirt());

    await harness.articles.update(shirt("Remera nueva"), 1);

    const state = await harness.articles.stateOf("p-1");

    expect(state?.article.name).toBe("Remera nueva");
    expect(state?.revision).toBe(2);
  });

  it("rechaza con ARTICLE_STALE y no escribe nada cuando la revisión no es la guardada", async () => {
    await harness.articles.insert(shirt());

    expect(await codeOf(harness.articles.update(shirt("Otra"), 7))).toBe(
      "ARTICLE_STALE",
    );

    const state = await harness.articles.stateOf("p-1");

    expect(state?.article.name).toBe("Remera");
    expect(state?.revision).toBe(1);
  });

  it("rechaza con ARTICLE_NOT_FOUND cuando el artículo no existe", async () => {
    expect(await codeOf(harness.articles.update(shirt(), 1))).toBe(
      "ARTICLE_NOT_FOUND",
    );
  });

  it("rechaza con ARTICLE_ALREADY_EXISTS cuando el id ya está guardado", async () => {
    await harness.articles.insert(shirt());

    expect(await codeOf(harness.articles.insert(shirt()))).toBe(
      "ARTICLE_ALREADY_EXISTS",
    );
  });

  it("rechaza con SKU_ALREADY_EXISTS el sku de otro artículo", async () => {
    await harness.articles.insert(shirt());

    expect(
      await codeOf(harness.articles.insert(phone("p-2", "Otro", "REM-S"))),
    ).toBe("SKU_ALREADY_EXISTS");
    expect(await harness.articles.findById("p-2")).toBeNull();
  });

  it("en el update, el sku de otro artículo se rechaza y no mueve la revisión", async () => {
    await harness.articles.insert(shirt());
    await harness.articles.insert(phone("p-2", "Celular", "CEL-1"));

    expect(
      await codeOf(
        harness.articles.update(phone("p-2", "Celular", "REM-S"), 1),
      ),
    ).toBe("SKU_ALREADY_EXISTS");

    const state = await harness.articles.stateOf("p-2");

    expect(state?.article.variants[0]?.sku).toBe("CEL-1");
    expect(state?.revision).toBe(1);
  });

  it("la revisión vencida gana sobre el sku ajeno", async () => {
    await harness.articles.insert(shirt());
    await harness.articles.insert(phone("p-2", "Celular", "CEL-1"));

    expect(
      await codeOf(
        harness.articles.update(phone("p-2", "Celular", "REM-S"), 9),
      ),
    ).toBe("ARTICLE_STALE");
  });

  it("dos escritores con la misma revisión: uno gana y el otro no pisa", async () => {
    await harness.articles.insert(shirt());

    const [first, second] = await Promise.allSettled([
      harness.articles.update(shirt("Remera A"), 1),
      harness.articles.update(shirt("Remera B"), 1),
    ]);
    const rejected = [first, second].filter(
      (result) => result.status === "rejected",
    );

    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason.code).toBe(
      "ARTICLE_STALE",
    );
    expect((await harness.articles.stateOf("p-1"))?.revision).toBe(2);
  });

  it("encuentra el artículo por el sku de una variante", async () => {
    await harness.articles.insert(shirt());

    expect((await harness.articles.findByVariantSku("REM-M"))?.id).toBe("p-1");
    expect(await harness.articles.findByVariantSku("NO-EXISTE")).toBeNull();
  });

  it("busca por nombre plegado, sin acentos ni mayúsculas", async () => {
    await harness.articles.insert(shirt());
    await harness.articles.insert(phone("p-2", "Teléfono", "CEL-1"));

    const page = await harness.articles.search({
      text: "TELEFONO",
      offset: 0,
      limit: 10,
    });

    expect(page.items.map((article) => article.id)).toEqual(["p-2"]);
    expect(page.total).toBe(1);
    expect(page.catalogTotal).toBe(2);
  });

  it("ordena por nombre plegado y desempata por id", async () => {
    await harness.articles.insert(phone("p-b", "bebida", "SKU-B"));
    await harness.articles.insert(phone("p-a", "Bebida", "SKU-A"));
    await harness.articles.insert(phone("p-c", "Aceite", "SKU-C"));

    const page = await harness.articles.search({ offset: 0, limit: 10 });

    expect(page.items.map((article) => article.id)).toEqual([
      "p-c",
      "p-a",
      "p-b",
    ]);
  });

  it("pagina y devuelve el total del filtro, no el de la ventana", async () => {
    await harness.articles.insert(phone("p-1", "Bebida cola", "SKU-1"));
    await harness.articles.insert(phone("p-2", "Bebida agua", "SKU-2"));
    await harness.articles.insert(phone("p-3", "Aceite", "SKU-3"));

    const page = await harness.articles.search({
      text: "bebida",
      offset: 1,
      limit: 1,
    });

    // Orden plegado: "bebida agua" (p-2) antes que "bebida cola" (p-1).
    expect(page.items.map((article) => article.id)).toEqual(["p-1"]);
    expect(page.total).toBe(2);
    expect(page.catalogTotal).toBe(3);
  });

  it("quita el artículo con sus variantes y sus valores", async () => {
    await harness.articles.insert(shirt());

    await harness.articles.remove("p-1");

    expect(await harness.articles.findById("p-1")).toBeNull();
    const variants = await harness.pool.query("select * from article_variants");
    const variantsValues = await harness.pool.query(
      "select * from article_variant_values",
    );

    expect(variants.rowCount).toBe(0);
    expect(variantsValues.rowCount).toBe(0);
  });
});
