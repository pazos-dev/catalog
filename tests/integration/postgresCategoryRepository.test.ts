import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import { PostgresConstraintError } from "../../src/postgres/index.js";
import Postgres from "../../src/postgres/postgres.js";
import { causeCodeOf, rejectionOf } from "./codeOf.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";
import racingPool from "./racingPool.js";

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (page: { items: readonly Category[] }): readonly string[] =>
  page.items.map((category) => category.id);

describe("PostgresCategoryRepository", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("categories");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it("guarda una categoría con los atributos que declara, en orden", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));
    await harness.attributes.save(new Attribute("a-color", "Color"));
    await harness.attributes.save(new Attribute("a-marca", "Marca"));

    await harness.categories.save(
      new Category("cat-ropa", "Ropa", ["a-talle", "a-color", "a-marca"]),
    );

    const found = await harness.categories.findById("cat-ropa");

    expect(found?.id).toBe("cat-ropa");
    expect(found?.name).toBe("Ropa");
    expect(found?.attributeIds).toEqual(["a-talle", "a-color", "a-marca"]);
  });

  it("devuelve null cuando no la tiene", async () => {
    expect(await harness.categories.findById("cat-ropa")).toBeNull();
  });

  it("reemplaza el nombre y los atributos al volver a guardar", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));

    await harness.categories.save(
      new Category("cat-ropa", "Ropa", ["a-talle"]),
    );

    await harness.categories.save(new Category("cat-ropa", "Indumentaria", []));

    const found = await harness.categories.findById("cat-ropa");

    expect(found?.name).toBe("Indumentaria");
    expect(found?.attributeIds).toEqual([]);
  });

  it("busca por texto plegado, sin acentos ni mayúsculas", async () => {
    await harness.categories.save(new Category("cat-1", "Tamaño"));
    await harness.categories.save(new Category("cat-2", "Bebidas"));

    const page = await harness.categories.search({
      text: "TAMANO",
      offset: 0,
      limit: 10,
    });

    expect(idsOf(page)).toEqual(["cat-1"]);
    expect(page.total).toBe(1);
  });

  it("ordena por nombre plegado y desempata por id", async () => {
    await harness.categories.save(new Category("cat-b", "bebidas"));
    await harness.categories.save(new Category("cat-a", "Bebidas"));
    await harness.categories.save(new Category("cat-c", "Aceites"));

    const page = await harness.categories.search({ offset: 0, limit: 10 });

    expect(idsOf(page)).toEqual(["cat-c", "cat-a", "cat-b"]);
    expect(page.total).toBe(3);
  });

  it("pagina y devuelve el total del filtro, no el de la ventana", async () => {
    await harness.categories.save(new Category("cat-1", "Bebidas"));
    await harness.categories.save(new Category("cat-2", "Bebidas sin azúcar"));
    await harness.categories.save(new Category("cat-3", "Carnes"));

    const page = await harness.categories.search({
      text: "bebida",
      offset: 1,
      limit: 1,
    });

    expect(idsOf(page)).toEqual(["cat-2"]);
    expect(page.total).toBe(2);
  });

  it("devuelve la ventana vacía con el total intacto cuando se pasa del final", async () => {
    await harness.categories.save(new Category("cat-1", "Bebidas"));

    const page = await harness.categories.search({ offset: 10, limit: 10 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(1);
  });

  it("filtra por el texto como texto y no como comodín", async () => {
    await harness.categories.save(new Category("cat-1", "100% carne"));
    await harness.categories.save(new Category("cat-2", "1000 carnes"));

    const page = await harness.categories.search({
      text: "0% ca",
      offset: 0,
      limit: 10,
    });

    expect(idsOf(page)).toEqual(["cat-1"]);
  });

  it("devuelve el nombre y los atributos del mismo instante", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));
    await harness.attributes.save(new Attribute("a-color", "Color"));

    await harness.categories.save(
      new Category("cat-ropa", "Ropa", ["a-talle"]),
    );

    // La categoría se renombra y cambia sus atributos justo después de la fila:
    // leer suelto devolvería el nombre viejo con los atributos nuevos.
    const categories = Postgres.categories(
      racingPool(harness.pool, () =>
        harness.categories.save(
          new Category("cat-ropa", "Indumentaria", ["a-color"]),
        ),
      ),
      harness.catalogName,
    );

    const found = await categories.findById("cat-ropa");

    expect(found?.name).toBe("Ropa");
    expect(found?.attributeIds).toEqual(["a-talle"]);
  });

  it("devuelve la página con los atributos del mismo instante", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));
    await harness.attributes.save(new Attribute("a-color", "Color"));

    await harness.categories.save(
      new Category("cat-ropa", "Ropa", ["a-talle"]),
    );

    const categories = Postgres.categories(
      racingPool(harness.pool, () =>
        harness.categories.save(
          new Category("cat-ropa", "Indumentaria", ["a-color"]),
        ),
      ),
      harness.catalogName,
    );

    const page = await categories.search({ offset: 0, limit: 10 });

    expect(page.items.map((category) => category.name)).toEqual(["Ropa"]);
    expect(page.items[0]?.attributeIds).toEqual(["a-talle"]);
    expect(page.total).toBe(1);
  });

  it("rechaza guardar una categoría que declara un atributo no guardado", async () => {
    const error = await rejectionOf(
      harness.categories.save(new Category("cat-ropa", "Ropa", ["a-talle"])),
    );

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");
    expect((error as Error).message).toMatch(/a-talle/);

    expect(await harness.categories.findById("cat-ropa")).toBeNull();
  });

  it("quita la categoría con sus atributos y deja de encontrarla", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));

    await harness.categories.save(
      new Category("cat-ropa", "Ropa", ["a-talle"]),
    );

    await harness.categories.remove("cat-ropa");

    expect(await harness.categories.findById("cat-ropa")).toBeNull();
    const leftovers = await harness.pool.query(
      "select * from category_attributes",
    );

    expect(leftovers.rowCount).toBe(0);
  });
});
