import { describe, expect, it } from "vitest";

import Category from "../../../../src/core/domain/category/category.js";
import { InvalidCategoryError } from "../../../../src/core/domain/category/categoryErrors.js";

describe("Category", () => {
  it("expone los datos recibidos", () => {
    const category = new Category("cat-1", "Carnes", ["c1", "c2"]);

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Carnes");
    expect(category.classificationIds).toEqual(["c1", "c2"]);
  });

  it("arranca sin clasificaciones", () => {
    expect(new Category("cat-1", "Carnes").classificationIds).toEqual([]);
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

  it("rechaza un id de clasificación en blanco", () => {
    expect(() => new Category("cat-1", "Carnes", ["c1", " "])).toThrow(
      InvalidCategoryError,
    );
  });

  it("no comparte el arreglo de clasificaciones con quien lo construye", () => {
    const classificationIds = ["c1"];

    const category = new Category("cat-1", "Carnes", classificationIds);
    classificationIds.push("c2");

    expect(category.classificationIds).toEqual(["c1"]);
  });

  it("no deja mutar las clasificaciones que declara", () => {
    const category = new Category("cat-1", "Carnes", ["c1"]);

    expect(() => {
      (category.classificationIds as string[]).push("c2");
    }).toThrow(TypeError);
    expect(category.declaresClassification("c2")).toBe(false);
  });

  it("no deja cambiar el id, el nombre ni las clasificaciones", () => {
    const category = new Category("cat-1", "Carnes", ["c1"]);

    expect(Reflect.set(category, "id", "cat-9")).toBe(false);
    expect(Reflect.set(category, "name", "Bebidas")).toBe(false);
    expect(Reflect.set(category, "classificationIds", ["c9"])).toBe(false);

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Carnes");
    expect(category.classificationIds).toEqual(["c1"]);
  });

  it("indica si declara una clasificación", () => {
    const category = new Category("cat-1", "Carnes", ["c1"]);

    expect(category.declaresClassification("c1")).toBe(true);
    expect(category.declaresClassification("c9")).toBe(false);
  });

  it("publica un código de error estable", () => {
    expect(() => new Category("", "Carnes")).toThrow(
      expect.objectContaining({ code: "CATEGORY_INVALID" }),
    );
  });
});
