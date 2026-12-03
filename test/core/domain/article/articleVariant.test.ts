import { describe, expect, it } from "vitest";

import ArticleVariant from "../../../../src/core/domain/article/articleVariant.js";
import { InvalidArticleError } from "../../../../src/core/domain/article/articleErrors.js";

/** Los valores de eje de una variante de prueba. */
const valores = (): { attributeId: string; value: string }[] => [
  { attributeId: "a-color", value: "Negro" },
];

describe("ArticleVariant", () => {
  it("expone su id, su nombre, su sku y sus atributos", () => {
    const variant = new ArticleVariant(
      "v-1",
      "iPhone 14 Negro",
      "SKU-1",
      valores(),
    );

    expect(variant.id).toBe("v-1");
    expect(variant.name).toBe("iPhone 14 Negro");
    expect(variant.sku).toBe("SKU-1");
    expect(variant.attributes).toEqual([
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no comparte ni deja mutar el arreglo de atributos", () => {
    const atributos = valores();
    const variant = new ArticleVariant(
      "v-1",
      "iPhone 14 Negro",
      "SKU-1",
      atributos,
    );

    atributos[0]!.value = "Blanco";

    expect(variant.attributes).toEqual([
      { attributeId: "a-color", value: "Negro" },
    ]);
    expect(() => {
      (variant.attributes as { attributeId: string; value: string }[]).push({
        attributeId: "a-talle",
        value: "M",
      });
    }).toThrow(TypeError);
    expect(Reflect.set(variant, "sku", "SKU-9")).toBe(false);
  });

  it("rechaza un id en blanco", () => {
    expect(() => new ArticleVariant(" ", "iPhone 14", "SKU-1", [])).toThrow(
      "el id de la variante no puede estar vacío",
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new ArticleVariant("v-1", " ", "SKU-1", [])).toThrow(
      "el nombre de la variante no puede estar vacío",
    );
  });

  it("rechaza un sku en blanco", () => {
    expect(() => new ArticleVariant("v-1", "iPhone 14", " ", [])).toThrow(
      "el sku de la variante no puede estar vacío",
    );
  });

  it("rechaza una lista de atributos nula en vez de reventar", () => {
    expect(
      () =>
        new ArticleVariant(
          "v-1",
          "iPhone 14",
          "SKU-1",
          null as unknown as readonly { attributeId: string; value: string }[],
        ),
    ).toThrow(InvalidArticleError);
    expect(
      () =>
        new ArticleVariant(
          "v-1",
          "iPhone 14",
          "SKU-1",
          null as unknown as readonly { attributeId: string; value: string }[],
        ),
    ).toThrow("los atributos de la variante deben ser una lista");
  });
});
