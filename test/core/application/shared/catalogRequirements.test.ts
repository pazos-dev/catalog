import { describe, expect, it } from "vitest";

import {
  ClassificationNotFoundError,
  UnknownClassificationOptionError,
} from "../../../../src/core/application/shared/applicationErrors.js";
import CatalogRequirements from "../../../../src/core/application/shared/catalogRequirements.js";
import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import Category from "../../../../src/core/domain/category/category.js";
import ClassificationOption from "../../../../src/core/domain/classification/classificationOption.js";
import { InvalidProductValueError } from "../../../../src/core/domain/product/productErrors.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

describe("CatalogRequirements", () => {
  const crearRepositorios = () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new InMemoryProductRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
    );
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
    );

    classifications.create({
      id: "c1",
      name: "Marca",
      options: [new ClassificationOption("o1", "La Superiora")],
    });
    categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    return { categoryRepository, classificationRepository, productRepository };
  };

  it("devuelve la categoría guardada", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CatalogRequirements.category(categoryRepository, "cat-1");

    expect(category.id).toBe("cat-1");
  });

  it("falla con código estable cuando la categoría no existe", () => {
    const { categoryRepository } = crearRepositorios();

    expect(() =>
      CatalogRequirements.category(categoryRepository, "cat-9"),
    ).toThrow(expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }));
  });

  it("devuelve la clasificación guardada", () => {
    const { classificationRepository } = crearRepositorios();
    const classification = CatalogRequirements.classification(
      classificationRepository,
      "c1",
    );

    expect(classification.id).toBe("c1");
  });

  it("falla con código estable cuando la clasificación no existe", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      CatalogRequirements.classification(classificationRepository, "c9"),
    ).toThrow(ClassificationNotFoundError);
  });

  it("devuelve el producto guardado y falla cuando no existe", () => {
    const { productRepository } = crearRepositorios();
    const product = new Product(
      "p-1",
      "Asado",
      "cat-1",
      [],
      [new ProductVariant("p-1", "SKU-1")],
    );

    productRepository.save(product);

    expect(CatalogRequirements.product(productRepository, "p-1")).toBe(product);
    expect(() => CatalogRequirements.product(productRepository, "p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("acepta una clasificación que la categoría declara", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CatalogRequirements.category(categoryRepository, "cat-1");

    expect(() =>
      CatalogRequirements.declaresClassification(category, "c1"),
    ).not.toThrow();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CatalogRequirements.category(categoryRepository, "cat-1");

    expect(() =>
      CatalogRequirements.declaresClassification(category, "c9"),
    ).toThrow(InvalidProductValueError);
    expect(() =>
      CatalogRequirements.declaresClassification(category, "c9"),
    ).toThrow("la categoría no declara la clasificación c9");
  });

  it("acepta una opción declarada y rechaza una desconocida", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      CatalogRequirements.declaresOption(classificationRepository, "c1", "o1"),
    ).not.toThrow();
    expect(() =>
      CatalogRequirements.declaresOption(classificationRepository, "c1", "o9"),
    ).toThrow(UnknownClassificationOptionError);
  });

  it("trata una clasificación inexistente como opción desconocida", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      CatalogRequirements.declaresOption(classificationRepository, "c9", "o1"),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_OPTION_NOT_FOUND" }),
    );
  });

  it("acepta valores declarados, con texto libre incluido", () => {
    const { classificationRepository } = crearRepositorios();
    const category = new Category("cat-2", "Bebidas", ["c1", "c2"]);

    expect(() =>
      CatalogRequirements.classifiedValues(
        [
          ProductClassificationValue.fromOption("c1", "o1"),
          ProductClassificationValue.fromText("c2", "Punta"),
        ],
        category,
        classificationRepository,
      ),
    ).not.toThrow();
  });

  it("rechaza dos valores para la misma clasificación", () => {
    const { categoryRepository, classificationRepository } =
      crearRepositorios();
    const category = CatalogRequirements.category(categoryRepository, "cat-1");

    expect(() =>
      CatalogRequirements.classifiedValues(
        [
          ProductClassificationValue.fromOption("c1", "o1"),
          ProductClassificationValue.fromText("c1", "otra"),
        ],
        category,
        classificationRepository,
      ),
    ).toThrow("la clasificación c1 está repetida");
  });

  it("rechaza el conjunto completo sin aceptar parte", () => {
    const { categoryRepository, classificationRepository } =
      crearRepositorios();
    const category = CatalogRequirements.category(categoryRepository, "cat-1");

    expect(() =>
      CatalogRequirements.classifiedValues(
        [
          ProductClassificationValue.fromText("c1", "ok"),
          ProductClassificationValue.fromText("c2", "mal"),
        ],
        category,
        classificationRepository,
      ),
    ).toThrow(expect.objectContaining({ code: "PRODUCT_VALUE_INVALID" }));
  });
});
