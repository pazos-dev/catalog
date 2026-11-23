import { describe, expect, it } from "vitest";

import InMemoryCategoryRepository from "../../infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../infrastructure/inMemoryProductRepository.js";
import ClassificationOption from "../domain/classification/classificationOption.js";
import ProductClassificationValue from "../domain/product/productValue.js";
import {
  CategoryNotFoundError,
  UnknownClassificationOptionError,
} from "./applicationErrors.js";
import CategoryApplication from "./categoryApplication.js";
import ClassificationApplication from "./classificationApplication.js";
import ProductApplication from "./productApplication.js";

const crearAplicaciones = () => {
  const categories = new CategoryApplication(new InMemoryCategoryRepository());
  const classifications = new ClassificationApplication(
    new InMemoryClassificationRepository(),
  );
  const products = new ProductApplication(
    categories,
    classifications,
    new InMemoryProductRepository(),
  );

  const marca = classifications.create("c1", "Marca", [
    new ClassificationOption("o1", "La Superiora"),
  ]);
  const corte = classifications.create("c2", "Corte");
  categories.create("cat-1", "Carnes", [marca.id, corte.id]);

  return { categories, classifications, products };
};

describe("ProductApplication", () => {
  it("crea el producto y lo deja guardado", () => {
    const { products } = crearAplicaciones();
    const product = products.create("p-1", "Asado", "cat-1");

    expect(products.find("p-1")).toBe(product);
    expect(product.values).toEqual([]);
  });

  it("acepta una opción declarada por su clasificación", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c1", "o1");

    expect(() =>
      products.create("p-1", "Asado", "cat-1", [value]),
    ).not.toThrow();
  });

  it("acepta texto libre", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c2", "Punta de espalda");

    expect(() =>
      products.create("p-1", "Asado", "cat-1", [value]),
    ).not.toThrow();
  });

  it("rechaza una categoría inexistente sin guardar el producto", () => {
    const { products } = crearAplicaciones();

    expect(() => products.create("p-1", "Asado", "cat-9")).toThrow(
      CategoryNotFoundError,
    );
    expect(products.find("p-1")).toBeNull();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c9", "algo");

    expect(() => products.create("p-1", "Asado", "cat-1", [value])).toThrow(
      "la categoría no declara la clasificación c9",
    );
    expect(products.find("p-1")).toBeNull();
  });

  it("rechaza una opción que la clasificación no declara", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c2", "o9");

    expect(() => products.create("p-1", "Asado", "cat-1", [value])).toThrow(
      UnknownClassificationOptionError,
    );
    expect(products.find("p-1")).toBeNull();
  });

  it("publica un código estable para la opción desconocida", () => {
    const { products } = crearAplicaciones();

    expect(() =>
      products.create("p-1", "Asado", "cat-1", [
        ProductClassificationValue.fromOption("c2", "o9"),
      ]),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_OPTION_NOT_FOUND" }),
    );
  });
});

describe("ClassificationApplication", () => {
  it("crea la clasificación y la deja guardada", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
    );
    const classification = classifications.create("c1", "Marca");

    expect(classifications.find("c1")).toBe(classification);
  });

  it("requiere una clasificación existente con código estable", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
    );

    expect(() => classifications.require("c9")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });
});
