import { describe, expect, it } from "vitest";

import Category from "../../../../src/core/domain/category/category.js";
import { InvalidCategoryError } from "../../../../src/core/domain/category/categoryErrors.js";

describe("Category", () => {
  it("expone los datos recibidos", () => {
    const category = new Category("cat-1", "Carnes", ["a1", "a2"]);

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Carnes");
    expect(category.attributeIds).toEqual(["a1", "a2"]);
  });

  it("arranca sin atributos", () => {
    expect(new Category("cat-1", "Carnes").attributeIds).toEqual([]);
  });

  it("rechaza un id en blanco", () => {
    expect(() => new Category("   ", "Carnes")).toThrow(InvalidCategoryError);
    expect(() => new Category("", "Carnes")).toThrow(
      "el id no puede estar vacío",
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new Category("cat-1", "  ")).toThrow(InvalidCategoryError);
    expect(() => new Category("cat-1", "  ")).toThrow(
      "el nombre no puede estar vacío",
    );
  });

  it("rechaza un id de atributo en blanco", () => {
    expect(() => new Category("cat-1", "Carnes", ["a1", " "])).toThrow(
      InvalidCategoryError,
    );
    expect(() => new Category("cat-1", "Carnes", ["a1", " "])).toThrow(
      "los ids de atributo no pueden estar vacíos",
    );
  });

  it("no comparte el arreglo de atributos con quien lo construye", () => {
    const attributeIds = ["a1"];

    const category = new Category("cat-1", "Carnes", attributeIds);
    attributeIds.push("a2");

    expect(category.attributeIds).toEqual(["a1"]);
  });

  it("no deja mutar los atributos que declara", () => {
    const category = new Category("cat-1", "Carnes", ["a1"]);

    expect(() => {
      (category.attributeIds as string[]).push("a2");
    }).toThrow(TypeError);
    expect(category.declaresAttribute("a2")).toBe(false);
  });

  it("no deja cambiar el id, el nombre ni los atributos", () => {
    const category = new Category("cat-1", "Carnes", ["a1"]);

    expect(Reflect.set(category, "id", "cat-9")).toBe(false);
    expect(Reflect.set(category, "name", "Bebidas")).toBe(false);
    expect(Reflect.set(category, "attributeIds", ["a9"])).toBe(false);

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Carnes");
    expect(category.attributeIds).toEqual(["a1"]);
  });

  it("indica si declara un atributo", () => {
    const category = new Category("cat-1", "Carnes", ["a1"]);

    expect(category.declaresAttribute("a1")).toBe(true);
    expect(category.declaresAttribute("a9")).toBe(false);
  });

  it("publica un código de error estable", () => {
    expect(() => new Category("", "Carnes")).toThrow(
      expect.objectContaining({ code: "CATEGORY_INVALID" }),
    );
  });
});
