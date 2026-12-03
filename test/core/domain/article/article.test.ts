import { describe, expect, it } from "vitest";

import Category from "../../../../src/core/domain/category/category.js";
import Article from "../../../../src/core/domain/article/article.js";
import { InvalidArticleError } from "../../../../src/core/domain/article/articleErrors.js";

const categoria = (attributeIds: readonly string[] = ["a-marca", "a-color"]) =>
  new Category("cat-cel", "Celulares", attributeIds);

describe("Article", () => {
  it("expone los datos recibidos", () => {
    const article = new Article("p-1", "iPhone 14", categoria(), [
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);

    expect(article.id).toBe("p-1");
    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe("cat-cel");
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("ordena los atributos como los declara la categoría", () => {
    const article = new Article("p-1", "iPhone 14", categoria(), [
      { attributeId: "a-color", value: "Negro" },
      { attributeId: "a-marca", value: "Apple" },
    ]);

    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("arranca sin atributos cuando la categoría no declara ninguno", () => {
    const article = new Article("p-1", "iPhone 14", categoria([]));

    expect(article.attributes).toEqual([]);
    expect(article.categoryId).toBe("cat-cel");
  });

  it("rechaza un id en blanco", () => {
    expect(() => new Article("   ", "iPhone 14", categoria([]))).toThrow(
      InvalidArticleError,
    );
    expect(() => new Article("", "iPhone 14", categoria([]))).toThrow(
      "el id no puede estar vacío",
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new Article("p-1", "  ", categoria([]))).toThrow(
      InvalidArticleError,
    );
    expect(() => new Article("p-1", "  ", categoria([]))).toThrow(
      "el nombre no puede estar vacío",
    );
  });

  it("rechaza un id nulo en vez de reventar", () => {
    // Un llamador sin tipos puede mandar `null`: el guard lo mira en runtime.
    expect(
      () => new Article(null as unknown as string, "iPhone 14", categoria([])),
    ).toThrow(InvalidArticleError);
    expect(
      () => new Article(null as unknown as string, "iPhone 14", categoria([])),
    ).toThrow(expect.objectContaining({ code: "ARTICLE_INVALID" }));
  });

  it("rechaza un nombre nulo en vez de reventar", () => {
    expect(
      () => new Article("p-1", null as unknown as string, categoria([])),
    ).toThrow(InvalidArticleError);
    expect(
      () => new Article("p-1", null as unknown as string, categoria([])),
    ).toThrow(expect.objectContaining({ code: "ARTICLE_INVALID" }));
  });

  it("rechaza un id de atributo en blanco", () => {
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria([]), [
          { attributeId: " ", value: "Apple" },
        ]),
    ).toThrow("el id del atributo no puede estar vacío");
  });

  it("rechaza un valor de atributo en blanco", () => {
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "  " },
          { attributeId: "a-color", value: "Negro" },
        ]),
    ).toThrow("el valor del atributo no puede estar vacío");
  });

  it("rechaza un atributo que la categoría no declara", () => {
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
          { attributeId: "a-color", value: "Negro" },
          { attributeId: "a-peso", value: "200 g" },
        ]),
    ).toThrow(InvalidArticleError);
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
          { attributeId: "a-color", value: "Negro" },
          { attributeId: "a-peso", value: "200 g" },
        ]),
    ).toThrow("el atributo a-peso no lo declara la categoría cat-cel");
  });

  it("rechaza un atributo declarado sin valor", () => {
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
        ]),
    ).toThrow(InvalidArticleError);
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
        ]),
    ).toThrow("falta el valor del atributo a-color");
  });

  it("rechaza un atributo repetido en la entrada", () => {
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
          { attributeId: "a-marca", value: "Samsung" },
          { attributeId: "a-color", value: "Negro" },
        ]),
    ).toThrow("el atributo a-marca está repetido");
  });

  it("no comparte el arreglo de valores con quien lo construye", () => {
    const valores = [
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ];

    const article = new Article("p-1", "iPhone 14", categoria(), valores);
    valores.push({ attributeId: "a-peso", value: "200 g" });
    valores[0]!.value = "Samsung";

    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no deja mutar los atributos que expone", () => {
    const article = new Article("p-1", "iPhone 14", categoria(), [
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);

    expect(() => {
      (article.attributes as { attributeId: string; value: string }[]).push({
        attributeId: "a-peso",
        value: "200 g",
      });
    }).toThrow(TypeError);
    expect(Reflect.set(article.attributes[0]!, "value", "Samsung")).toBe(false);
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no deja cambiar el id, el nombre, la categoría ni los atributos", () => {
    const article = new Article("p-1", "iPhone 14", categoria(), [
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);

    expect(Reflect.set(article, "id", "p-9")).toBe(false);
    expect(Reflect.set(article, "name", "Otro")).toBe(false);
    expect(Reflect.set(article, "categoryId", "cat-otra")).toBe(false);
    expect(Reflect.set(article, "attributes", [])).toBe(false);

    expect(article.id).toBe("p-1");
    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe("cat-cel");
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("publica un código de error estable", () => {
    expect(() => new Article("", "iPhone 14", categoria([]))).toThrow(
      expect.objectContaining({ code: "ARTICLE_INVALID" }),
    );
    expect(
      () =>
        new Article("p-1", "iPhone 14", categoria(), [
          { attributeId: "a-marca", value: "Apple" },
          { attributeId: "a-marca", value: "Samsung" },
          { attributeId: "a-color", value: "Negro" },
        ]),
    ).toThrow(expect.objectContaining({ code: "ARTICLE_INVALID" }));
  });
});
