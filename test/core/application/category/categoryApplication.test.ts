import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "../../../../src/core/application/shared/applicationErrors.js";
import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";

const crearAplicacion = (
  nombresDeClasificacion: readonly string[] = ["Marca"],
) => {
  const classificationRepository = new InMemoryClassificationRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
  );

  nombresDeClasificacion.forEach((name, index) =>
    classifications.create({ id: `c${index + 1}`, name }),
  );

  const categories = new CategoryApplication(
    new InMemoryCategoryRepository(),
    classificationRepository,
  );

  return { categories, classifications };
};

describe("CategoryApplication", () => {
  it("crea la categoría y la deja guardada", () => {
    const { categories } = crearAplicacion();
    const category = categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    expect(categories.find("cat-1")).toBe(category);
    expect(category.name).toBe("Carnes");
  });

  it("devuelve null al buscar una categoría inexistente", () => {
    expect(crearAplicacion().categories.find("cat-9")).toBeNull();
  });

  it("falla con código estable al requerir una categoría inexistente", () => {
    const { categories } = crearAplicacion();

    expect(() => categories.require("cat-9")).toThrow(CategoryNotFoundError);
    expect(() => categories.require("cat-9")).toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
  });

  it("no guarda nada cuando el dominio rechaza los datos", () => {
    const { categories } = crearAplicacion();

    expect(() => categories.create({ id: "cat-1", name: "  " })).toThrow();
    expect(categories.find("cat-1")).toBeNull();
  });

  it("rechaza una clasificación inexistente sin guardar la categoría", () => {
    const { categories } = crearAplicacion();

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Carnes",
        classificationFieldIds: ["c9"],
      }),
    ).toThrow(expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }));
    expect(categories.find("cat-1")).toBeNull();
  });

  it("rechaza nombres que solo difieren en acentos", () => {
    const { categories } = crearAplicacion(["Tamaño", "Tamano"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
  });

  it.each(["!!!", "Ω", "≡≡", "\uFB01", "\u1AB0"])(
    "rechaza la clasificación %s porque no deja ninguna llave de atributo",
    (name) => {
      const { categories } = crearAplicacion([name]);

      expect(() =>
        categories.create({
          id: "cat-1",
          name: "Celulares",
          classificationFieldIds: ["c1"],
        }),
      ).toThrow(expect.objectContaining({ code: "ATTRIBUTE_KEY_EMPTY" }));
      expect(categories.find("cat-1")).toBeNull();
    },
  );

  it("rechaza una clasificación cuyo nombre choca con un campo fijo", () => {
    const { categories } = crearAplicacion(["Name"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_RESERVED" }),
    );
  });

  it("rechaza la clasificación Sku porque el registro plano ya tiene sku", () => {
    const { categories } = crearAplicacion(["Sku"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1"],
      }),
    ).toThrow("usa la llave reservada sku");
  });

  it("rechaza nombres que solo difieren en mayúsculas y espacios", () => {
    const { categories } = crearAplicacion(["  Marca", "marca  "]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
    expect(categories.find("cat-1")).toBeNull();
  });

  it("acepta nombres distintos aunque compartan una palabra", () => {
    const { categories } = crearAplicacion(["Marca", "Marca del producto"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).not.toThrow();
  });

  it("rechaza dos clasificaciones con el mismo nombre sin guardar la categoría", () => {
    const { categories } = crearAplicacion(["Marca", "Marca"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
    expect(categories.find("cat-1")).toBeNull();
  });
});
