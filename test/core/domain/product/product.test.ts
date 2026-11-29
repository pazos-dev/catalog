import { describe, expect, it } from "vitest";

import Product from "../../../../src/core/domain/product/product.js";
import {
  InvalidProductError,
  InvalidProductValueError,
  InvalidProductVariantError,
} from "../../../../src/core/domain/product/productErrors.js";
import ProductGuard from "../../../../src/core/domain/product/productGuard.js";
import ProductRules from "../../../../src/core/domain/product/productRules.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";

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
    const crear = () => new Product("p-1", "Asado", "cat-1", [], []);

    expect(crear).toThrow(InvalidProductError);
    expect(crear).toThrow("el producto debe tener al menos una variante");
  });

  it("rechaza dos variantes con el mismo sku", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1"),
      new ProductVariant("v-2", "SKU-1"),
    ];
    const crear = () => new Product("p-1", "Asado", "cat-1", [], variants);

    expect(crear).toThrow(InvalidProductVariantError);
    expect(crear).toThrow("el sku SKU-1 está repetido");
  });

  it("rechaza dos variantes con el mismo id", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1"),
      new ProductVariant("p-1", "SKU-2"),
    ];
    const crear = () => new Product("p-1", "Asado", "cat-1", [], variants);

    expect(crear).toThrow(InvalidProductVariantError);
    expect(crear).toThrow("la variante p-1 está repetida");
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

  it("rechaza dos variantes con la misma combinación de ejes", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1", [
        ProductClassificationValue.fromOption("c1", "o1"),
      ]),
      new ProductVariant("v-2", "SKU-2", [
        ProductClassificationValue.fromOption("c1", "o1"),
      ]),
    ];
    const crear = () => new Product("p-1", "Asado", "cat-1", [], variants);

    expect(crear).toThrow(InvalidProductVariantError);
    expect(crear).toThrow("la combinación de ejes de la variante");
  });

  it("rechaza variantes que no cubren los mismos ejes", () => {
    const variants = [
      new ProductVariant("p-1", "SKU-1", [
        ProductClassificationValue.fromOption("c1", "o1"),
      ]),
      new ProductVariant("v-2", "SKU-2"),
    ];
    const crear = () => new Product("p-1", "Asado", "cat-1", [], variants);

    expect(crear).toThrow(InvalidProductVariantError);
    expect(crear).toThrow("todas las variantes deben cubrir los mismos ejes");
  });
});

describe("ProductRules", () => {
  const variante = (id: string, ...values: ProductClassificationValue[]) =>
    new ProductVariant(id, `SKU-${id}`, values);

  it("combina los ejes en una llave ordenada e independiente del orden", () => {
    const uno = variante(
      "v-1",
      ProductClassificationValue.fromOption("c1", "o1"),
      ProductClassificationValue.fromText("c2", "Punta"),
    );
    const dos = variante(
      "v-2",
      ProductClassificationValue.fromText("c2", "Punta"),
      ProductClassificationValue.fromOption("c1", "o1"),
    );

    expect(ProductRules.axisCombination(uno)).toBe("c1=o1|c2=text:Punta");
    expect(ProductRules.axisCombination(dos)).toBe(
      ProductRules.axisCombination(uno),
    );
  });

  it("distingue una opción del texto libre con el mismo valor", () => {
    const opcion = variante(
      "v-1",
      ProductClassificationValue.fromOption("c1", "o1"),
    );
    const texto = variante(
      "v-2",
      ProductClassificationValue.fromText("c1", "o1"),
    );

    expect(ProductRules.axisCombination(opcion)).not.toBe(
      ProductRules.axisCombination(texto),
    );
  });

  it("reconoce las variantes que cubren exactamente los mismos ejes", () => {
    const uno = variante(
      "v-1",
      ProductClassificationValue.fromOption("c1", "o1"),
    );
    const mismo = variante(
      "v-2",
      ProductClassificationValue.fromOption("c1", "o2"),
    );
    const distinto = variante(
      "v-3",
      ProductClassificationValue.fromOption("c2", "o1"),
    );

    expect(ProductRules.coversSameAxes(uno, mismo)).toBe(true);
    expect(ProductRules.coversSameAxes(uno, distinto)).toBe(false);
  });

  it("considera iguales dos variantes sin ejes", () => {
    expect(ProductRules.coversSameAxes(variante("v-1"), variante("v-2"))).toBe(
      true,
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

describe("ProductGuard.validUnrepeatedClassification", () => {
  it("acepta clasificaciones distintas y las registra", () => {
    const seen = new Set<string>();

    expect(() =>
      ProductGuard.validUnrepeatedClassification("c1", seen),
    ).not.toThrow();
    expect(() =>
      ProductGuard.validUnrepeatedClassification("c2", seen),
    ).not.toThrow();
    expect(seen).toEqual(new Set(["c1", "c2"]));
  });

  it("rechaza una clasificación repetida con código estable", () => {
    const seen = new Set<string>();

    ProductGuard.validUnrepeatedClassification("c1", seen);

    expect(() =>
      ProductGuard.validUnrepeatedClassification("c1", seen),
    ).toThrow(InvalidProductValueError);
    expect(() =>
      ProductGuard.validUnrepeatedClassification("c1", seen),
    ).toThrow("la clasificación c1 está repetida");
  });
});

describe("Product.createdAt", () => {
  it("usa la hora actual cuando el llamador no informa la fecha", () => {
    const product = new Product("p-1", "Asado", "cat-1", [], base());

    expect(Number.isNaN(Date.parse(product.createdAt))).toBe(false);
  });

  it("conserva la fecha informada", () => {
    const product = new Product(
      "p-1",
      "Asado",
      "cat-1",
      [],
      base(),
      "2024-01-15T10:00:00.000Z",
    );

    expect(product.createdAt).toBe("2024-01-15T10:00:00.000Z");
  });

  it("rechaza una fecha de creación que no es un instante", () => {
    expect(
      () => new Product("p-1", "Asado", "cat-1", [], base(), "ayer"),
    ).toThrow(InvalidProductError);
  });
});

describe("Product.updatedAt", () => {
  it("arranca igual a la fecha de creación", () => {
    const product = new Product(
      "p-1",
      "Asado",
      "cat-1",
      [],
      base(),
      "2024-01-15T10:00:00.000Z",
    );

    expect(product.updatedAt).toBe("2024-01-15T10:00:00.000Z");
  });

  it("rechaza una fecha de modificación que no es un instante", () => {
    expect(
      () =>
        new Product(
          "p-1",
          "Asado",
          "cat-1",
          [],
          base(),
          "2024-01-15T10:00:00.000Z",
          "ayer",
        ),
    ).toThrow(InvalidProductError);
  });
});
