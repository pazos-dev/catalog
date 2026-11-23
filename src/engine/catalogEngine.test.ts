import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "../core/application/applicationErrors.js";
import ClassificationOption from "../core/domain/classification/classificationOption.js";
import ProductClassificationValue from "../core/domain/product/productValue.js";
import InMemoryCategoryRepository from "../infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../infrastructure/inMemoryProductRepository.js";
import CatalogEngine from "./catalogEngine.js";

describe("CatalogEngine", () => {
  it("arma las tres aplicaciones con repositorios en memoria por defecto", () => {
    const motor = new CatalogEngine();

    expect(motor.categories).toBeDefined();
    expect(motor.classifications).toBeDefined();
    expect(motor.products).toBeDefined();
  });

  it("permite crear y recuperar una categoría", () => {
    const motor = new CatalogEngine();
    const category = motor.categories.create("cat-1", "Carnes");

    expect(motor.categories.find("cat-1")).toBe(category);
  });

  it("usa los repositorios inyectados", () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new InMemoryProductRepository();

    const motor = new CatalogEngine({
      categoryRepository,
      classificationRepository,
      productRepository,
    });

    const category = motor.categories.create("cat-1", "Carnes");

    expect(categoryRepository.findById("cat-1")).toBe(category);
  });

  it("dos motores no comparten estado", () => {
    const uno = new CatalogEngine();
    const otro = new CatalogEngine();

    uno.categories.create("cat-1", "Carnes");

    expect(otro.categories.find("cat-1")).toBeNull();
  });

  it("crea un producto con opción y texto libre de punta a punta", () => {
    const motor = new CatalogEngine();
    const marca = motor.classifications.create("c1", "Marca", [
      new ClassificationOption("o1", "La Superiora"),
    ]);
    motor.classifications.create("c2", "Corte");
    motor.categories.create("cat-1", "Carnes", [marca.id, "c2"]);

    const product = motor.products.create("p-1", "Asado", "cat-1", [
      ProductClassificationValue.fromOption("c1", "o1"),
      ProductClassificationValue.fromText("c2", "Punta de espalda"),
    ]);

    expect(product.values.map((value) => value.optionId ?? value.text)).toEqual(
      ["o1", "Punta de espalda"],
    );
  });

  it("propaga el error de aplicación cuando la categoría no existe", () => {
    const motor = new CatalogEngine();

    expect(() => motor.products.create("p-1", "Asado", "cat-9")).toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
  });

  it("CategoryNotFoundError es el error exportado por la capa de aplicación", () => {
    const motor = new CatalogEngine();

    expect(() => motor.categories.require("cat-9")).toThrow(
      CategoryNotFoundError,
    );
  });
});
