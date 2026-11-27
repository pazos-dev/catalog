import { describe, expect, it } from "vitest";

import { InvalidProductVariantError } from "../../../../src/core/domain/product/productErrors.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";

describe("ProductVariant", () => {
  it("expone id, sku y valores", () => {
    const variant = new ProductVariant("v-1", "IPH14-NEGRO");

    expect(variant.id).toBe("v-1");
    expect(variant.sku).toBe("IPH14-NEGRO");
    expect(variant.values).toEqual([]);
  });

  it("rechaza un id vacío", () => {
    expect(() => new ProductVariant("  ", "SKU-1")).toThrow(
      InvalidProductVariantError,
    );
  });

  it("rechaza un sku en blanco", () => {
    expect(() => new ProductVariant("v-1", "  ")).toThrow(
      "el sku no puede estar vacío",
    );
  });

  it("rechaza dos valores de la misma clasificación", () => {
    const values = [
      ProductClassificationValue.fromOption("c1", "o1"),
      ProductClassificationValue.fromText("c1", "otro"),
    ];

    expect(() => new ProductVariant("v-1", "SKU-1", values)).toThrow(
      "la clasificación c1 está repetida",
    );
  });

  it("publica un código de error estable", () => {
    expect(() => new ProductVariant("v-1", "")).toThrow(
      expect.objectContaining({ code: "PRODUCT_VARIANT_INVALID" }),
    );
  });
});
