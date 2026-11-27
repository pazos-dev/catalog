import { describe, expect, it } from "vitest";

import Classification from "../../../../src/core/domain/classification/classification.js";
import { InvalidClassificationError } from "../../../../src/core/domain/classification/classificationErrors.js";
import ClassificationOption from "../../../../src/core/domain/classification/classificationOption.js";

const marca = new ClassificationOption("o1", "La Superiora");
const coto = new ClassificationOption("o2", "Coto");

describe("Classification", () => {
  it("expone los datos recibidos", () => {
    const classification = new Classification("c1", "Marca", [marca]);

    expect(classification.id).toBe("c1");
    expect(classification.name).toBe("Marca");
    expect(classification.options).toEqual([marca]);
  });

  it("acepta una clasificación sin opciones", () => {
    expect(new Classification("c1", "Marca").options).toEqual([]);
  });

  it("declara las opciones que recibió", () => {
    const classification = new Classification("c1", "Marca", [marca, coto]);

    expect(classification.declaresOption("o1")).toBe(true);
    expect(classification.declaresOption("o9")).toBe(false);
  });

  it("rechaza un id vacío", () => {
    expect(() => new Classification("  ", "Marca")).toThrow(
      InvalidClassificationError,
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new Classification("c1", "  ")).toThrow(
      "el nombre no puede estar vacío",
    );
  });

  it("rechaza opciones con id repetido", () => {
    const repetida = new ClassificationOption("o1", "Otro nombre");

    expect(() => new Classification("c1", "Marca", [marca, repetida])).toThrow(
      "la opción o1 está repetida",
    );
  });

  it("publica un código de error estable", () => {
    expect(() => new Classification("", "Marca")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_INVALID" }),
    );
  });
});

describe("ClassificationOption", () => {
  it("rechaza un id vacío", () => {
    expect(() => new ClassificationOption("", "Coto")).toThrow(
      InvalidClassificationError,
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new ClassificationOption("o1", "  ")).toThrow(
      InvalidClassificationError,
    );
  });

  it("compara por identidad", () => {
    expect(marca.equals(new ClassificationOption("o1", "Otro nombre"))).toBe(
      true,
    );
    expect(marca.equals(coto)).toBe(false);
  });
});
