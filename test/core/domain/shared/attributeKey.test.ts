import { describe, expect, it } from "vitest";

import { attributeKey } from "../../../../src/core/domain/shared/attributeKey.js";

describe("attributeKey", () => {
  it("deriva la llave en minúsculas para una sola palabra", () => {
    expect(attributeKey("Marca")).toBe("marca");
    expect(attributeKey("MARCA")).toBe("marca");
  });

  it("quita los acentos y la eñe", () => {
    expect(attributeKey("Tamaño")).toBe("tamano");
    expect(attributeKey("Código")).toBe("codigo");
    expect(attributeKey("Über")).toBe("uber");
  });

  it("usa camelCase entre palabras separadas por espacios", () => {
    expect(attributeKey("Peso neto")).toBe("pesoNeto");
    expect(attributeKey("Peso Neto Bruto")).toBe("pesoNetoBruto");
  });

  it("usa camelCase con separadores que no son espacios", () => {
    expect(attributeKey("Código-bar")).toBe("codigoBar");
    expect(attributeKey("price_usd")).toBe("priceUsd");
    expect(attributeKey("Price (USD)")).toBe("priceUsd");
  });

  it("ignora los separadores repetidos y los de los bordes", () => {
    expect(attributeKey("  Marca  ")).toBe("marca");
    expect(attributeKey("Peso   neto")).toBe("pesoNeto");
    expect(attributeKey("--Marca--")).toBe("marca");
  });

  it("descarta los caracteres que no son alfanuméricos", () => {
    expect(attributeKey("Ω")).toBe("");
    expect(attributeKey("≡Marca≠")).toBe("marca");
  });

  it("devuelve una llave vacía cuando no hay ningún alfanumérico", () => {
    expect(attributeKey("")).toBe("");
    expect(attributeKey("!!!")).toBe("");
    expect(attributeKey("   ")).toBe("");
  });

  it("mantiene los dígitos sin capitalizar la palabra que sigue", () => {
    expect(attributeKey("Peso 3D")).toBe("peso3d");
    expect(attributeKey("3 puertas")).toBe("3Puertas");
  });

  it("descarta las marcas combinantes sueltas", () => {
    expect(attributeKey("n\u0303")).toBe("n");
    expect(attributeKey("Taman\u0303o")).toBe("tamano");
  });

  it("trata las marcas combinantes extendidas como separador de palabra", () => {
    expect(attributeKey("Nombre\u1AB0Compuesto")).toBe("nombreCompuesto");
    expect(attributeKey("Marca\uFE20Oculta")).toBe("marcaOculta");
    expect(attributeKey("Peso\u20D0Neto")).toBe("pesoNeto");
    expect(attributeKey("Símbolo\u1DC0Raro")).toBe("simboloRaro");
  });

  it("descarta lo que no se descompone a ASCII y separa palabras alrededor", () => {
    expect(attributeKey("\uFB01")).toBe("");
    expect(attributeKey("A\uFB01B")).toBe("aB");
    expect(attributeKey("ПесоО")).toBe("");
    expect(attributeKey("正方形")).toBe("");
    expect(attributeKey("Marca\u00A0Neta")).toBe("marcaNeta");
    expect(attributeKey("Marca😀Neta")).toBe("marcaNeta");
  });

  it("deriva la misma llave para nombres que solo cambian en mayúsculas o acentos", () => {
    expect(attributeKey("Tamaño")).toBe(attributeKey("TAMANO"));
    expect(attributeKey("tamano")).toBe(attributeKey("TAMAÑO"));
  });
});
