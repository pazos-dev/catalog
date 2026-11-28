import { describe, expect, it } from "vitest";

import Product from "../../../../src/core/domain/product/product.js";
import type { ProductFilter } from "../../../../src/core/domain/product/productQuery.js";
import ProductFilterRules from "../../../../src/core/domain/product/productFilterRules.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import { ProductFilterRules as ExportedFilterRules } from "../../../../src/index.js";

/** Un adaptador externo recibe la semántica del filtro por la raíz del paquete. */
describe("ProductFilterRules público", () => {
  it("sale por la raíz con los predicados que necesita un adaptador", () => {
    expect(ExportedFilterRules).toBe(ProductFilterRules);
    expect(typeof ExportedFilterRules.matchesFilter).toBe("function");
    expect(typeof ExportedFilterRules.matchingVariants).toBe("function");
    expect(typeof ExportedFilterRules.compare).toBe("function");
  });
});

/** Producto con una variante base; los ejes se pasan aparte. */
const crearProducto = (
  id: string,
  name: string,
  valores: readonly ProductClassificationValue[] = [],
  variantes?: readonly ProductVariant[],
) =>
  new Product(
    id,
    name,
    "cat-cel",
    valores,
    variantes ?? [new ProductVariant(id, `${id}-base`)],
  );

/** Teléfono con marca descriptiva y dos variantes de color. */
const telefono = () =>
  crearProducto(
    "p-1",
    "iPhone 14",
    [ProductClassificationValue.fromText("c-marca", "Apple")],
    [
      new ProductVariant("v-negro", "IPH14-NEGRO", [
        ProductClassificationValue.fromOption("c-color", "o-negro"),
      ]),
      new ProductVariant("v-azul", "IPH14-AZUL", [
        ProductClassificationValue.fromOption("c-color", "o-azul"),
      ]),
    ],
  );

describe("ProductFilterRules.matchesFilter", () => {
  it("deja pasar el producto cuando no hay filtro", () => {
    expect(ProductFilterRules.matchesFilter(telefono(), undefined)).toBe(true);
  });

  it("deja pasar el producto cuando el filtro no restringe nada", () => {
    expect(ProductFilterRules.matchesFilter(telefono(), {})).toBe(true);
  });

  it("rechaza el producto de otra categoría", () => {
    const filtro: ProductFilter = { categoryId: "cat-comp" };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(false);
  });

  it("acepta el producto de la categoría filtrada", () => {
    const filtro: ProductFilter = { categoryId: "cat-cel" };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(true);
  });

  it("filtra por un atributo descriptivo del producto", () => {
    const filtro: ProductFilter = {
      attributes: [{ classificationId: "c-marca", text: "Apple" }],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(true);
  });

  it("rechaza cuando el producto no informa la clasificación filtrada", () => {
    const filtro: ProductFilter = {
      attributes: [{ classificationId: "c-origen", text: "Apple" }],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(false);
  });

  it("hace OR entre las opciones de la misma clasificación", () => {
    const filtro: ProductFilter = {
      axisValues: [
        { classificationId: "c-color", optionIds: ["o-negro", "o-azul"] },
      ],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(true);
  });

  it("hace AND entre clasificaciones distintas", () => {
    const filtro: ProductFilter = {
      attributes: [{ classificationId: "c-marca", text: "Apple" }],
      axisValues: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(true);
  });

  it("rechaza cuando una de las clasificaciones del filtro no coincide", () => {
    const filtro: ProductFilter = {
      attributes: [{ classificationId: "c-marca", text: "Apple" }],
      axisValues: [{ classificationId: "c-color", optionIds: ["o-blanco"] }],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(false);
  });

  it("filtra el texto libre sin distinguir mayúsculas ni acentos", () => {
    const producto = crearProducto("p-9", "Cámara Réflex", [
      ProductClassificationValue.fromText("c-modelo", "Réflex D90"),
    ]);

    expect(
      ProductFilterRules.matchesFilter(producto, {
        attributes: [{ classificationId: "c-modelo", text: "REFLEX" }],
      }),
    ).toBe(true);
  });

  it("no confunde el texto libre con una opción declarada", () => {
    const filtro: ProductFilter = {
      axisValues: [{ classificationId: "c-color", text: "negro" }],
    };

    expect(ProductFilterRules.matchesFilter(telefono(), filtro)).toBe(false);
  });
});

describe("ProductFilterRules.compare", () => {
  const ordenar = (
    productos: readonly Product[],
    sort: { field: "name" | "id"; direction: "asc" | "desc" },
  ) =>
    [...productos]
      .sort((uno, otro) => ProductFilterRules.compare(uno, otro, sort))
      .map((producto) => producto.id);

  it("ordena por nombre ascendente y desempata por id", () => {
    const productos = [
      crearProducto("p-2", "banana"),
      crearProducto("p-1", "Ávila"),
      crearProducto("p-3", "cereza"),
    ];

    expect(ordenar(productos, { field: "name", direction: "asc" })).toEqual([
      "p-1",
      "p-2",
      "p-3",
    ]);
  });

  it("ordena por nombre descendente con el mismo desempate por id", () => {
    const productos = [
      crearProducto("p-2", "banana"),
      crearProducto("p-1", "Ávila"),
      crearProducto("p-3", "cereza"),
    ];

    expect(ordenar(productos, { field: "name", direction: "desc" })).toEqual([
      "p-3",
      "p-2",
      "p-1",
    ]);
  });

  it("desempata por id cuando los nombres empatan sin acentos", () => {
    const productos = [
      crearProducto("p-2", "avila"),
      crearProducto("p-1", "Ávila"),
    ];

    expect(ordenar(productos, { field: "name", direction: "asc" })).toEqual([
      "p-1",
      "p-2",
    ]);
  });

  it("ordena por id descendente", () => {
    const productos = [
      crearProducto("p-1", "uno"),
      crearProducto("p-3", "tres"),
      crearProducto("p-2", "dos"),
    ];

    expect(ordenar(productos, { field: "id", direction: "desc" })).toEqual([
      "p-3",
      "p-2",
      "p-1",
    ]);
  });
});

describe("ProductFilterRules.matchesText", () => {
  it("coincide con parte del nombre sin distinguir mayúsculas", () => {
    expect(ProductFilterRules.matchesText(telefono(), "iphone")).toBe(true);
  });

  it("coincide con el sku de una variante", () => {
    expect(ProductFilterRules.matchesText(telefono(), "azul")).toBe(true);
  });

  it("no coincide cuando el texto no está ni en el nombre ni en los skus", () => {
    expect(ProductFilterRules.matchesText(telefono(), "samsung")).toBe(false);
  });

  it("deja pasar todo cuando el texto viene en blanco", () => {
    expect(ProductFilterRules.matchesText(telefono(), "   ")).toBe(true);
  });
});
