import { describe, expect, it } from "vitest";

import Category from "../../../../src/core/domain/category/category.js";
import { InvalidCategoryError } from "../../../../src/core/domain/category/categoryErrors.js";

describe("Category", () => {
  it("expone los datos recibidos", () => {
    const category = new Category("cat-1", "Carnes", ["c1", "c2"]);

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Carnes");
    expect(category.classificationFieldIds).toEqual(["c1", "c2"]);
  });

  it("acepta una categoría sin clasificaciones", () => {
    expect(new Category("cat-1", "Carnes").classificationFieldIds).toEqual([]);
  });

  it("rechaza un id vacío", () => {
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

  it("rechaza un id de clasificación vacío", () => {
    expect(() => new Category("cat-1", "Carnes", ["c1", " "])).toThrow(
      InvalidCategoryError,
    );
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
