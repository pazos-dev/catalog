import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import { PostgresConstraintError } from "../../src/postgres/index.js";
import { causeCodeOf, rejectionOf } from "./codeOf.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

const brand = new Attribute("a-marca", "Marca");
const size = new Attribute("a-talle", "Talle", true);
const clothing = new Category("cat-ropa", "Ropa", ["a-marca", "a-talle"]);

/** El artículo que tiene que seguir leyéndose en todos los casos (S13). */
const shirt = new Article({
  id: "p-1",
  name: "Remera",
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
  ],
});

describe("Lectura del artículo frente a las bajas entre agregados", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("parity");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.attributes.save(brand);
    await harness.attributes.save(size);
    await harness.categories.save(clothing);
    await harness.articles.insert(shirt);
  });

  /** La lectura completa: el artículo por id y la página que lo contiene. */
  const expectReadable = async (): Promise<void> => {
    const found = await harness.articles.findById("p-1");
    const page = await harness.articles.search({ offset: 0, limit: 10 });

    expect(found?.name).toBe("Remera");
    expect(found?.categoryId).toBe("cat-ropa");
    expect(found?.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(found?.variants.map((variant) => variant.sku)).toEqual(["REM-S"]);
    expect(page.items.map((article) => article.id)).toEqual(["p-1"]);
    expect(page.total).toBe(1);
    expect(page.catalogTotal).toBe(1);
  };

  it("lee el artículo y devuelve la página coherente después de un alta normal", async () => {
    await expectReadable();
  });

  it("rechaza quitar la categoría que tiene artículos y el artículo se sigue leyendo", async () => {
    // La clave foránea no es un rechazo del puerto: el almacén impide la baja y
    // quien llama lo distingue por clase y por código (S18).
    const error = await rejectionOf(harness.categories.remove("cat-ropa"));

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");

    expect((await harness.categories.findById("cat-ropa"))?.id).toBe(
      "cat-ropa",
    );
    await expectReadable();
  });

  it("rechaza quitar un atributo que la categoría declara y el artículo se sigue leyendo", async () => {
    const error = await rejectionOf(harness.attributes.remove("a-marca"));

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");
    expect((error as Error).message).toMatch(/a-marca/);

    expect((await harness.attributes.findById("a-marca"))?.id).toBe("a-marca");
    await expectReadable();
  });

  it("rechaza el alta con una categoría que no está guardada y no deja el artículo", async () => {
    const stray = new Article({
      id: "p-2",
      name: "Otra",
      category: new Category("cat-fantasma", "Fantasma", ["a-marca"]),
      attributes: [brand],
      values: [{ attributeId: "a-marca", value: "Nike" }],
      variants: [
        { id: "v-2", name: "Otra única", sku: "OTRA-1", attributes: [] },
      ],
    });

    const error = await rejectionOf(harness.articles.insert(stray));

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");
    expect((error as Error).message).toMatch(/cat-fantasma/);

    expect(await harness.articles.findById("p-2")).toBeNull();
    await expectReadable();
  });
});
