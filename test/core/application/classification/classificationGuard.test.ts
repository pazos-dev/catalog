import { describe, expect, it } from "vitest";

import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import {
  ClassificationNotFoundError,
  UnknownClassificationOptionError,
} from "../../../../src/core/application/classification/classificationErrors.js";
import ClassificationGuard from "../../../../src/core/application/classification/classificationGuard.js";
import ClassificationOption from "../../../../src/core/domain/classification/classificationOption.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

describe("ClassificationGuard", () => {
  const crearRepositorios = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
      new InMemoryCategoryRepository(),
      new InMemoryProductRepository(),
    );

    classifications.create({
      id: "c1",
      name: "Marca",
      options: [new ClassificationOption("o1", "La Superiora")],
    });

    return { classificationRepository };
  };

  it("devuelve la clasificación guardada", () => {
    const { classificationRepository } = crearRepositorios();
    const classification = ClassificationGuard.existing(
      classificationRepository,
      "c1",
    );

    expect(classification.id).toBe("c1");
  });

  it("falla con código estable cuando la clasificación no existe", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      ClassificationGuard.existing(classificationRepository, "c9"),
    ).toThrow(ClassificationNotFoundError);
  });

  it("acepta una opción declarada y rechaza una desconocida", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      ClassificationGuard.validDeclaredOption(
        classificationRepository,
        "c1",
        "o1",
      ),
    ).not.toThrow();
    expect(() =>
      ClassificationGuard.validDeclaredOption(
        classificationRepository,
        "c1",
        "o9",
      ),
    ).toThrow(UnknownClassificationOptionError);
  });

  it("trata una clasificación inexistente como opción desconocida", () => {
    const { classificationRepository } = crearRepositorios();

    expect(() =>
      ClassificationGuard.validDeclaredOption(
        classificationRepository,
        "c9",
        "o1",
      ),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_OPTION_NOT_FOUND" }),
    );
  });
});
