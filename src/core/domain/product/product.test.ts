import { describe, expect, it } from "vitest";

import Category from "../category/category.js";
import Product from "./product.js";
import {
  InvalidProductError,
  InvalidProductValueError,
} from "./productErrors.js";
import ProductGuard from "./productGuard.js";
import ProductClassificationValue from "./productValue.js";
import ProductVariant from "./productVariant.js";

const carnes = new Category("cat-1", "Carnes", ["c1", "c2"]);

/** Variante base mínima: el producto siempre nace con una. */
const base = () => [new ProductVariant("p-1", "SKU-1")];

describe("Product", () => {
  it("expone los datos recibidos", () => {
    const product = new Product("p-1", "Asado", "cat-1", [], base());

    expect(product.id).toBe("p-1");
    expect(product.name).toBe("Asado");
    expect(product.categoryId).toBe("cat-1");
    expect(product.values).toEqual([]);
  });

  it("rechaza un id vacío", () => {
    expect(() => new Product("  ", "Asado", "cat-1", [], base())).toThrow(
      InvalidProductError,
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new Product("p-1", "  ", "cat-1", [], base())).toThrow(
      "el nombre no puede estar vacío",
    );
  });

  it("rechaza un producto sin categoría", () => {
    expect(() => new Product("p-1", "Asado", "", [], base())).toThrow(
      InvalidProductError,
    );
  });

  it("publica un código de error estable", () => {
    expect(() => new Product("", "Asado", "cat-1", [], base())).toThrow(
      expect.objectContaining({ code: "PRODUCT_INVALID" }),
    );
  });

  it("exige al menos una variante", () => {
    expect(() => new Product("p-1", "Asado", "cat-1", [], [])).toThrow(
      "el producto debe tener al menos una variante",
    );
  });

  it("rechaza dos variantes con el mismo sku", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1"),
      new ProductVariant("v-2", "SKU-1"),
    ];

    expect(() => new Product("p-1", "Asado", "cat-1", [], variants)).toThrow(
      "el sku SKU-1 está repetido",
    );
  });

  it("rechaza dos variantes con el mismo id", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1"),
      new ProductVariant("p-1", "SKU-2"),
    ];

    expect(() => new Product("p-1", "Asado", "cat-1", [], variants)).toThrow(
      "la variante p-1 está repetida",
    );
  });

  it("rechaza la misma clasificación en el producto y en sus variantes", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1", [
        ProductClassificationValue.fromOption("c1", "o1"),
      ]),
    ];

    expect(
      () =>
        new Product(
          "p-1",
          "Asado",
          "cat-1",
          [ProductClassificationValue.fromText("c1", "La Superiora")],
          variants,
        ),
    ).toThrow(
      "la clasificación c1 no puede estar en el producto y en sus variantes",
    );
  });

  it("rechaza variantes que no cubren los mismos ejes", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1", [
        ProductClassificationValue.fromOption("c1", "o1"),
      ]),
      new ProductVariant("v-2", "SKU-2"),
    ];

    expect(() => new Product("p-1", "Asado", "cat-1", [], variants)).toThrow(
      "todas las variantes deben cubrir los mismos ejes",
    );
  });
});

describe("ProductClassificationValue", () => {
  it("crea un valor por opción", () => {
    const value = ProductClassificationValue.fromOption("c1", "o1");

    expect(value.classificationId).toBe("c1");
    expect(value.optionId).toBe("o1");
    expect(value.text).toBeNull();
    expect(value.isFreeText).toBe(false);
  });

  it("crea un valor por texto libre", () => {
    const value = ProductClassificationValue.fromText("c1", "Punta de espalda");

    expect(value.optionId).toBeNull();
    expect(value.text).toBe("Punta de espalda");
    expect(value.isFreeText).toBe(true);
  });

  it("rechaza una clasificación vacía", () => {
    expect(() => ProductClassificationValue.fromOption("", "o1")).toThrow(
      InvalidProductValueError,
    );
    expect(() => ProductClassificationValue.fromText("  ", "texto")).toThrow(
      InvalidProductValueError,
    );
  });

  it("rechaza una opción o un texto vacíos", () => {
    expect(() => ProductClassificationValue.fromOption("c1", " ")).toThrow(
      "la opción no puede estar vacía",
    );
    expect(() => ProductClassificationValue.fromText("c1", " ")).toThrow(
      "el texto no puede estar vacío",
    );
  });

  it("compara contenido y clasificación", () => {
    const uno = ProductClassificationValue.fromOption("c1", "o1");

    expect(uno.equals(ProductClassificationValue.fromOption("c1", "o1"))).toBe(
      true,
    );
    expect(uno.equals(ProductClassificationValue.fromOption("c2", "o1"))).toBe(
      false,
    );
    expect(uno.equals(ProductClassificationValue.fromText("c1", "o1"))).toBe(
      false,
    );
  });
});

describe("ProductGuard.validValues", () => {
  it("acepta valores de clasificaciones declaradas por la categoría", () => {
    const values = [
      ProductClassificationValue.fromOption("c1", "o1"),
      ProductClassificationValue.fromText("c2", "Punta de espalda"),
    ];

    expect(() => ProductGuard.validValues(values, carnes)).not.toThrow();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const values = [ProductClassificationValue.fromText("c9", "algo")];

    expect(() => ProductGuard.validValues(values, carnes)).toThrow(
      InvalidProductValueError,
    );
    expect(() => ProductGuard.validValues(values, carnes)).toThrow(
      "no declara la clasificación c9",
    );
  });

  it("rechaza dos valores para la misma clasificación", () => {
    const values = [
      ProductClassificationValue.fromOption("c1", "o1"),
      ProductClassificationValue.fromText("c1", "otro"),
    ];

    expect(() => ProductGuard.validValues(values, carnes)).toThrow(
      "la clasificación c1 está repetida",
    );
  });

  it("rechaza el conjunto completo sin aceptar parte", () => {
    const values = [
      ProductClassificationValue.fromText("c1", "ok"),
      ProductClassificationValue.fromText("c9", "mal"),
    ];

    expect(() => ProductGuard.validValues(values, carnes)).toThrow(
      InvalidProductValueError,
    );
  });
});
