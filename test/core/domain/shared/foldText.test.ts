import { describe, expect, it } from "vitest";

import { foldText } from "../../../../src/core/domain/shared/foldText.js";

describe("foldText", () => {
  it("pasa a minúsculas y quita los acentos", () => {
    expect(foldText("Cámara Réflex")).toBe("camara reflex");
  });

  it("recorta los espacios de los extremos", () => {
    expect(foldText("  Marca  ")).toBe("marca");
  });

  it("conserva los dígitos y los espacios internos", () => {
    expect(foldText("Peso neto 2")).toBe("peso neto 2");
  });

  it("deja vacío lo que sólo tiene espacios", () => {
    expect(foldText("   ")).toBe("");
  });

  it("conserva la puntuación y las mayúsculas ya plegadas", () => {
    expect(foldText("50% OFF")).toBe("50% off");
  });

  it("pliega la diéresis y la eñe sin perder la letra", () => {
    expect(foldText("Piñón Ágil")).toBe("pinon agil");
  });
});
