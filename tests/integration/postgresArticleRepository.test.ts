import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import Postgres from "../../src/postgres/postgres.js";
import codeOf from "./codeOf.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";
import racingPool from "./racingPool.js";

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

/** El artículo con otro nombre, otros valores y otras variantes: la foto lo distingue. */
const repainted = (): Article =>
  new Article({
    id: "p-1",
    name: "Remera nueva",
    category: clothing,
    attributes: [brand, size],
    values: [{ attributeId: "a-marca", value: "Adidas" }],
    variants: [
      {
        id: "v-3",
        name: "Remera única",
        sku: "REM-UNICA",
        attributes: [{ attributeId: "a-talle", value: "L" }],
      },
    ],
  });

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

  it("no tiene estado de un artículo que no existe", async () => {
    expect(await harness.articles.stateOf("p-1")).toBeNull();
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

  it("nombra la carrera que ganó por el índice único del sku", async () => {
    // Dos altas a la vez: gane el pre-chequeo o el índice, el rechazo se nombra
    // igual y no queda ninguna de las dos filas a medias.
    const results = await Promise.allSettled([
      harness.articles.insert(phone("p-a", "Celular A", "MISMO-SKU")),
      harness.articles.insert(phone("p-b", "Celular B", "MISMO-SKU")),
    ]);
    const rejected = results.flatMap((result) =>
      result.status === "rejected" ? [result.reason as { code?: string }] : [],
    );

    expect(rejected.map((error) => error.code)).toEqual(["SKU_ALREADY_EXISTS"]);

    const page = await harness.articles.search({ offset: 0, limit: 10 });

    expect(page.catalogTotal).toBe(1);
    expect(page.items[0]?.variants.map((variant) => variant.sku)).toEqual([
      "MISMO-SKU",
    ]);
  });

  it("nombra el rechazo de la clave primaria cuando el pre-chequeo ya pasó", async () => {
    // El alta del otro artículo entra recién después de este chequeo de existencia,
    // así que la que rechaza es la clave primaria y no el chequeo.
    const late = Postgres.articles(
      racingPool(
        harness.pool,
        () => harness.articles.insert(phone("p-a", "Celular A", "SKU-A")),
        /select 1 from \w+\.articles/,
      ),
      harness.catalogName,
    );

    expect(await codeOf(late.insert(phone("p-a", "Celular A", "SKU-B")))).toBe(
      "ARTICLE_ALREADY_EXISTS",
    );

    const page = await harness.articles.search({ offset: 0, limit: 10 });

    expect(page.catalogTotal).toBe(1);
    expect(page.items[0]?.variants.map((variant) => variant.sku)).toEqual([
      "SKU-A",
    ]);
  });

  it("nombra el rechazo del índice único cuando el pre-chequeo ya pasó", async () => {
    // El alta del otro artículo entra recién después de este pre-chequeo, así que
    // la que rechaza es la restricción única y no el chequeo: es la rama que traduce
    // la violación, la que en serie nunca se alcanza.
    const late = Postgres.articles(
      racingPool(
        harness.pool,
        () => harness.articles.insert(phone("p-b", "Celular B", "MISMO-SKU")),
        /not \(id = any/,
      ),
      harness.catalogName,
    );

    expect(
      await codeOf(late.insert(phone("p-a", "Celular A", "MISMO-SKU"))),
    ).toBe("SKU_ALREADY_EXISTS");

    const page = await harness.articles.search({ offset: 0, limit: 10 });

    expect(page.catalogTotal).toBe(1);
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

  it("cuenta el total y el del catálogo sin filtro", async () => {
    await harness.articles.insert(phone("p-1", "Bebida cola", "SKU-1"));
    await harness.articles.insert(phone("p-2", "Aceite", "SKU-2"));

    const page = await harness.articles.search({ offset: 0, limit: 10 });

    // Sin filtro los dos totales son el mismo: el del catálogo.
    expect(page.total).toBe(2);
    expect(page.catalogTotal).toBe(2);
  });

  it("reemplaza los valores del artículo al actualizarlo", async () => {
    await harness.articles.insert(shirt());

    const repainted = new Article({
      id: "p-1",
      name: "Remera",
      category: clothing,
      attributes: [brand, size],
      values: [{ attributeId: "a-marca", value: "Adidas" }],
      variants: [
        {
          id: "v-1",
          name: "Remera única",
          sku: "REM-1",
          attributes: [{ attributeId: "a-talle", value: "S" }],
        },
      ],
    });

    await harness.articles.update(repainted, 1);

    const found = await harness.articles.findById("p-1");

    expect(found?.attributes).toEqual([
      { attributeId: "a-marca", value: "Adidas" },
    ]);
    expect(found?.variants.map((variant) => variant.id)).toEqual(["v-1"]);
  });

  it("devuelve la ventana vacía con el total intacto cuando se pasa del final", async () => {
    await harness.articles.insert(phone("p-1", "Bebida", "SKU-1"));

    const page = await harness.articles.search({ offset: 10, limit: 10 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(1);
    expect(page.catalogTotal).toBe(1);
  });

  it("devuelve el artículo y sus listas del mismo instante", async () => {
    await harness.articles.insert(shirt());

    // El artículo se actualiza justo después de leer su fila: leer suelto
    // devolvería el nombre viejo con los valores y las variantes nuevas.
    const articles = Postgres.articles(
      racingPool(harness.pool, () => harness.articles.update(repainted(), 1)),
      harness.catalogName,
    );

    const found = await articles.findById("p-1");

    expect(found?.name).toBe("Remera");
    expect(found?.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(found?.variants.map((variant) => variant.id)).toEqual([
      "v-1",
      "v-2",
    ]);
  });

  it("devuelve la página con el artículo del mismo instante", async () => {
    await harness.articles.insert(shirt());

    const articles = Postgres.articles(
      racingPool(harness.pool, () => harness.articles.update(repainted(), 1)),
      harness.catalogName,
    );

    const page = await articles.search({ offset: 0, limit: 10 });

    expect(page.items.map((article) => article.name)).toEqual(["Remera"]);
    expect(page.items[0]?.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(page.items[0]?.variants.map((variant) => variant.id)).toEqual([
      "v-1",
      "v-2",
    ]);
  });

  it("guarda el orden nuevo de los valores y de las variantes al actualizar", async () => {
    const color = new Attribute("a-color", "Color");
    const material = new Attribute("a-material", "Material");
    const volume = new Attribute("a-volumen", "Volumen", true);
    const closure = new Attribute("a-cierre", "Cierre", true);
    const bottles = new Category("cat-botella", "Botellas", [
      "a-color",
      "a-material",
      "a-volumen",
      "a-cierre",
    ]);

    await harness.attributes.save(color);
    await harness.attributes.save(material);
    await harness.attributes.save(volume);
    await harness.attributes.save(closure);
    await harness.categories.save(bottles);

    /** Un artículo de dos valores fijos y dos variantes, con las listas al revés. */
    const bottle = (
      values: readonly (readonly [string, string])[],
      variantIds: readonly string[],
    ): Article =>
      new Article({
        id: "p-botella",
        name: "Botella",
        category: bottles,
        attributes: [color, material, volume, closure],
        values: values.map(([attributeId, value]) => ({ attributeId, value })),
        variants: variantIds.map((variantId) => ({
          id: variantId,
          name: `Botella ${variantId}`,
          sku: `SKU-${variantId}`,
          attributes: [
            { attributeId: "a-cierre", value: "Rosca" },
            { attributeId: "a-volumen", value: "1L" },
          ],
        })),
      });

    await harness.articles.insert(
      bottle(
        [
          ["a-material", "Vidrio"],
          ["a-color", "Rojo"],
        ],
        ["v-1", "v-2"],
      ),
    );
    await harness.articles.update(
      bottle(
        [
          ["a-material", "Acero"],
          ["a-color", "Azul"],
        ],
        ["v-2", "v-1"],
      ),
      1,
    );

    const found = await harness.articles.findById("p-botella");

    // El orden guardado es el de la categoría, no el de la entrada.
    expect(found?.attributes).toEqual([
      { attributeId: "a-color", value: "Azul" },
      { attributeId: "a-material", value: "Acero" },
    ]);
    expect(found?.variants.map((variant) => variant.id)).toEqual([
      "v-2",
      "v-1",
    ]);
    expect(found?.variants[0]?.attributes).toEqual([
      { attributeId: "a-volumen", value: "1L" },
      { attributeId: "a-cierre", value: "Rosca" },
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

  it("actualiza sólo el nombre y deja las listas iguales", async () => {
    // El caso que sostiene el delta: si la lista no cambió, no se vuelve a escribir.
    await harness.articles.insert(shirt());

    await harness.articles.update(shirt("Remera nueva"), 1);

    const state = await harness.articles.stateOf("p-1");

    expect(state?.revision).toBe(2);
    expect(state?.article.name).toBe("Remera nueva");
    expect(state?.article.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(
      state?.article.variants.map((variant) => ({
        id: variant.id,
        name: variant.name,
        sku: variant.sku,
      })),
    ).toEqual([
      { id: "v-1", name: "Remera S", sku: "REM-S" },
      { id: "v-2", name: "Remera M", sku: "REM-M" },
    ]);
    expect(
      state?.article.variants.map((variant) => variant.attributes),
    ).toEqual([
      [{ attributeId: "a-talle", value: "S" }],
      [{ attributeId: "a-talle", value: "M" }],
    ]);
  });

  it("reordena los valores del artículo y las variantes al actualizar", async () => {
    // El único (article_id, position) no admite el intercambio transitorio de dos
    // filas: el update tiene que dejar las dos posiciones y el orden informado.
    const color = new Attribute("a-color", "Color");
    const finish = new Attribute("a-acabado", "Acabado");
    const painted = new Category("cat-pintado", "Pintado", [
      "a-color",
      "a-acabado",
      "a-talle",
    ]);
    const paintedBackwards = new Category(
      "cat-pintado-alreves",
      "Pintado al revés",
      ["a-acabado", "a-color", "a-talle"],
    );

    await harness.attributes.save(color);
    await harness.attributes.save(finish);
    await harness.categories.save(painted);
    await harness.categories.save(paintedBackwards);

    /** Una lata de dos valores fijos y dos variantes. */
    const can = (
      category: Category,
      attributes: readonly [Attribute, Attribute, Attribute],
      variantIds: readonly string[],
    ): Article =>
      new Article({
        id: "p-lata",
        name: "Lata",
        category,
        attributes: [...attributes],
        values: [
          { attributeId: "a-color", value: "Rojo" },
          { attributeId: "a-acabado", value: "Mate" },
        ],
        variants: variantIds.map((id) => ({
          id,
          name: `Lata ${id}`,
          sku: `LATA-${id}`,
          attributes: [{ attributeId: "a-talle", value: id }],
        })),
      });

    await harness.articles.insert(
      can(painted, [color, finish, size], ["v-1", "v-2"]),
    );
    await harness.articles.update(
      can(paintedBackwards, [finish, color, size], ["v-2", "v-1"]),
      1,
    );

    const found = await harness.articles.findById("p-lata");

    // El orden guardado es el de la categoría nueva: los dos valores cambiaron de
    // posición sin violar la clave, y las variantes quedaron al revés.
    expect(found?.attributes).toEqual([
      { attributeId: "a-acabado", value: "Mate" },
      { attributeId: "a-color", value: "Rojo" },
    ]);
    expect(
      found?.variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        attributes: variant.attributes,
      })),
    ).toEqual([
      {
        id: "v-2",
        sku: "LATA-v-2",
        attributes: [{ attributeId: "a-talle", value: "v-2" }],
      },
      {
        id: "v-1",
        sku: "LATA-v-1",
        attributes: [{ attributeId: "a-talle", value: "v-1" }],
      },
    ]);
  });

  it("quita la variante que ya no está y deja la otra en su lugar", async () => {
    await harness.articles.insert(shirt());

    const onlyFirst = new Article({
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

    await harness.articles.update(onlyFirst, 1);

    const found = await harness.articles.findById("p-1");

    expect(found?.variants.map((variant) => variant.id)).toEqual(["v-1"]);
    expect(found?.variants[0]?.sku).toBe("REM-S");
    expect(found?.variants[0]?.attributes).toEqual([
      { attributeId: "a-talle", value: "S" },
    ]);
    // La que salió se fue con su sku y su valor: no queda nada que la nombre.
    expect(await harness.articles.findByVariantSku("REM-M")).toBeNull();
  });

  it("deja a la variante con menos valores cuando la categoría tiene menos ejes", async () => {
    const color = new Attribute("a-color", "Color", true);
    const twoAxes = new Category("cat-dos-ejes", "Dos ejes", [
      "a-marca",
      "a-talle",
      "a-color",
    ]);
    const oneAxis = new Category("cat-un-eje", "Un eje", [
      "a-marca",
      "a-talle",
    ]);

    await harness.attributes.save(color);
    await harness.categories.save(twoAxes);
    await harness.categories.save(oneAxis);

    /** Un artículo con los ejes que declara la categoría, en su orden. */
    const boxed = (
      category: Category,
      attributes: readonly Attribute[],
      withColor: boolean,
    ): Article =>
      new Article({
        id: "p-caja",
        name: "Caja",
        category,
        attributes,
        values: [{ attributeId: "a-marca", value: "Nike" }],
        variants: ["S", "M"].map((position) => ({
          id: `v-${position}`,
          name: `Caja ${position}`,
          sku: `CAJA-${position}`,
          attributes: withColor
            ? [
                { attributeId: "a-talle", value: position },
                { attributeId: "a-color", value: "Rojo" },
              ]
            : [{ attributeId: "a-talle", value: position }],
        })),
      });

    await harness.articles.insert(boxed(twoAxes, [brand, size, color], true));
    await harness.articles.update(boxed(oneAxis, [brand, size], false), 1);

    const found = await harness.articles.findById("p-caja");

    expect(found?.variants.map((variant) => variant.sku)).toEqual([
      "CAJA-S",
      "CAJA-M",
    ]);
    expect(found?.variants.map((variant) => variant.attributes)).toEqual([
      [{ attributeId: "a-talle", value: "S" }],
      [{ attributeId: "a-talle", value: "M" }],
    ]);
  });

  it("deja vacíos los valores del artículo cuando la categoría no tiene atributos fijos", async () => {
    // La lista nueva vacía: el barrido arranca en 0 y se lleva los valores viejos.
    const onlyAxes = new Category("cat-solo-ejes", "Solo ejes", ["a-talle"]);

    await harness.categories.save(onlyAxes);
    await harness.articles.insert(shirt());

    const withoutValues = new Article({
      id: "p-1",
      name: "Remera",
      category: onlyAxes,
      attributes: [size],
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

    await harness.articles.update(withoutValues, 1);

    const found = await harness.articles.findById("p-1");

    expect(found?.attributes).toEqual([]);
    expect(found?.variants.map((variant) => variant.sku)).toEqual([
      "REM-S",
      "REM-M",
    ]);
  });

  it("deja sin valores a la variante cuando la categoría no tiene ejes", async () => {
    // La variante sigue en su lugar y pierde todos sus valores: el barrido por
    // variante arranca en 0 y no toca la fila de la variante.
    const onlyFixed = new Category("cat-solo-fijos", "Solo fijos", ["a-marca"]);

    await harness.categories.save(onlyFixed);
    await harness.articles.insert(shirt());

    const withoutAxes = new Article({
      id: "p-1",
      name: "Remera",
      category: onlyFixed,
      attributes: [brand],
      values: [{ attributeId: "a-marca", value: "Nike" }],
      variants: [
        { id: "v-1", name: "Remera S", sku: "REM-S", attributes: [] },
        { id: "v-2", name: "Remera M", sku: "REM-M", attributes: [] },
      ],
    });

    await harness.articles.update(withoutAxes, 1);

    const found = await harness.articles.findById("p-1");

    expect(found?.type).toBe("simple");
    expect(found?.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(found?.variants.map((variant) => variant.attributes)).toEqual([
      [],
      [],
    ]);
  });

  // R3-003: la única lectura con foto que no tenía prueba de carrera.
  it("encuentra por sku sin devolver un artículo que ya no lo tiene", async () => {
    await harness.articles.insert(shirt());
    const renamed = new Article({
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
        {
          id: "v-2",
          name: "Remera M",
          sku: "REM-X",
          attributes: [{ attributeId: "a-talle", value: "M" }],
        },
      ],
    });

    // El sku cambia justo después de que la lectura resolvió quién lo tenía: sin
    // la foto, la segunda consulta devolvería un artículo que ya no lo lleva.
    const articles = Postgres.articles(
      racingPool(
        harness.pool,
        () => harness.articles.update(renamed, 1),
        /select article_id from \w+\.article_variants where sku/,
      ),
      harness.catalogName,
    );

    const found = await articles.findByVariantSku("REM-M");

    expect(found?.id).toBe("p-1");
    expect(found?.variants.some((variant) => variant.sku === "REM-M")).toBe(
      true,
    );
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

  it("no falla al quitar un artículo que no está", async () => {
    await expect(harness.articles.remove("p-1")).resolves.toBeUndefined();
  });
});
