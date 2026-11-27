import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import CategoryGuard from "../../../../src/core/application/category/categoryGuard.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

describe("CategoryGuard", () => {
  const crearRepositorios = () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new InMemoryProductRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
      categoryRepository,
      productRepository,
    );
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
      productRepository,
    );

    classifications.create({ id: "c1", name: "Marca" });
    categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    return { categoryRepository };
  };

  it("devuelve la categoría guardada", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CategoryGuard.existing(categoryRepository, "cat-1");

    expect(category.id).toBe("cat-1");
  });

  it("falla con código estable cuando la categoría no existe", () => {
    const { categoryRepository } = crearRepositorios();

    expect(() => CategoryGuard.existing(categoryRepository, "cat-9")).toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
  });
});
