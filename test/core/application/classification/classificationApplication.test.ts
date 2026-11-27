import { describe, expect, it } from "vitest";

import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";

describe("ClassificationApplication", () => {
  it("crea la clasificación y la deja guardada", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
    );
    const classification = classifications.create({ id: "c1", name: "Marca" });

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
