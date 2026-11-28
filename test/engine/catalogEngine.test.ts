import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "../../src/core/application/category/categoryErrors.js";
import ProductClassificationValue from "../../src/core/domain/product/productValue.js";
import InMemoryCategoryRepository from "../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../src/infrastructure/inMemoryProductRepository.js";
import CatalogEngine from "../../src/engine/catalogEngine.js";

const crearMotor = () =>
  new CatalogEngine({
    categoryRepository: new InMemoryCategoryRepository(),
    classificationRepository: new InMemoryClassificationRepository(),
    productRepository: new InMemoryProductRepository(),
  });

describe("CatalogEngine", () => {
  it("arma las aplicaciones con los repositorios que recibe", () => {
    const motor = crearMotor();

    expect(motor.categories).toBeDefined();
    expect(motor.classifications).toBeDefined();
    expect(motor.productCommands).toBeDefined();
    expect(motor.productQueries).toBeDefined();
  });

  it("permite crear y recuperar una categoría", () => {
    const motor = crearMotor();
    const category = motor.categories.create({ id: "cat-1", name: "Carnes" });

    expect(motor.categories.find("cat-1")).toBe(category);
  });

  it("guarda en los repositorios que la app aportó", () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const motor = new CatalogEngine({
      categoryRepository,
      classificationRepository: new InMemoryClassificationRepository(),
      productRepository: new InMemoryProductRepository(),
    });

    const category = motor.categories.create({ id: "cat-1", name: "Carnes" });

    expect(categoryRepository.findById("cat-1")).toBe(category);
  });

  it("dos motores no comparten estado", () => {
    const uno = crearMotor();
    const otro = crearMotor();

    uno.categories.create({ id: "cat-1", name: "Carnes" });

    expect(otro.categories.find("cat-1")).toBeNull();
  });

  it("crea un producto con opción y texto libre de punta a punta", () => {
    const motor = crearMotor();
    const marca = motor.classifications.create({
      id: "c1",
      name: "Marca",
      options: [{ id: "o1", name: "La Superiora" }],
    });
    motor.classifications.create({ id: "c2", name: "Corte" });
    motor.categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: [marca.id, "c2"],
    });

    const product = motor.productCommands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "CAR-ASADO-01",
      values: [
        ProductClassificationValue.fromOption("c1", "o1"),
        ProductClassificationValue.fromText("c2", "Punta de espalda"),
      ],
    });

    expect(product.values.map((value) => value.optionId ?? value.text)).toEqual(
      ["o1", "Punta de espalda"],
    );
  });

  it("propaga el error de aplicación cuando la categoría no existe", () => {
    const motor = crearMotor();

    expect(() =>
      motor.productCommands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-9",
        sku: "SKU-1",
      }),
    ).toThrow(expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }));
  });

  it("expone el error de la capa de aplicación", () => {
    const motor = crearMotor();

    expect(() => motor.categories.require("cat-9")).toThrow(
      CategoryNotFoundError,
    );
  });

  it("usa la política de sku que recibe en las opciones", () => {
    const motor = new CatalogEngine({
      categoryRepository: new InMemoryCategoryRepository(),
      classificationRepository: new InMemoryClassificationRepository(),
      productRepository: new InMemoryProductRepository(),
      skuPolicy: ({ productName }) => `ENGINE-${productName.toUpperCase()}`,
    });

    motor.categories.create({ id: "cat-1", name: "Carnes" });

    const product = motor.productCommands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "ENGINE-ASADO",
    ]);
  });
});
