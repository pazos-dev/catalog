import { describe, expect, it } from "vitest";

import { foldText } from "../../../../src/core/domain/shared/foldText.js";

describe("foldText", () => {
  it("pasa el texto a minúsculas", () => {
    expect(foldText("Peso Neto")).toBe("peso neto");
  });

  it("quita los acentos", () => {
    expect(foldText("Tamaño")).toBe("tamano");
    expect(foldText("Celúlares")).toBe("celulares");
  });

  it("pliega mayúsculas y acentos en la misma pasada", () => {
    expect(foldText("ÁRBOL Añejo")).toBe("arbol anejo");
  });

  it("deja igual el texto que ya es plano y minúsculo", () => {
    expect(foldText("peso neto")).toBe("peso neto");
  });
});
