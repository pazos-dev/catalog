import { describe, expect, it } from "vitest";

import {
  ProductQueryFilterError,
  ProductQueryLimitError,
  ProductQueryOffsetError,
  ProductQuerySortError,
} from "../../../../src/core/application/product/productErrors.js";
import ProductQueryGuard from "../../../../src/core/application/product/productQueryGuard.js";
import type {
  ProductFilter,
  ProductQuery,
  ProductSort,
} from "../../../../src/core/domain/product/productQuery.js";

/** Consulta completa; la composición con valores por defecto es de la aplicación. */
const consulta = (
  page: { offset: number; limit: number },
  extra: { filter?: ProductFilter; sort?: ProductSort } = {},
): ProductQuery => ({
  sort: extra.sort ?? { field: "name", direction: "asc" },
  page,
  ...(extra.filter === undefined ? {} : { filter: extra.filter }),
});

describe("ProductQueryGuard.validQuery", () => {
  it("acepta la primera página con el orden por defecto", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: 0, limit: 20 })),
    ).not.toThrow;
  });

  it("acepta el límite máximo", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: 0, limit: 100 })),
    ).not.toThrow();
  });

  it("acepta un filtro declarado con opciones", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta(
          { offset: 0, limit: 20 },
          {
            filter: {
              categoryId: "cat-cel",
              attributes: [
                { classificationId: "c-marca", optionIds: ["o-apple"] },
              ],
              axisValues: [{ classificationId: "c-color", text: "negro" }],
            },
          },
        ),
      ),
    ).not.toThrow();
  });

  it("acepta un texto de búsqueda en blanco como ausencia de restricción", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta({ offset: 0, limit: 20 }, { filter: { text: "   " } }),
      ),
    ).not.toThrow();
  });

  it("rechaza un offset negativo", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: -1, limit: 20 })),
    ).toThrow(ProductQueryOffsetError);
  });

  it("rechaza un offset no entero", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: 1.5, limit: 20 })),
    ).toThrow(ProductQueryOffsetError);
  });

  it("rechaza un límite cero", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: 0, limit: 0 })),
    ).toThrow(ProductQueryLimitError);
  });

  it("rechaza un límite mayor al tope de la página", () => {
    expect(() =>
      ProductQueryGuard.validQuery(consulta({ offset: 0, limit: 101 })),
    ).toThrow("El límite 101 de la página debe estar entre 1 y 100");
  });

  it("rechaza un campo de orden desconocido", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta(
          { offset: 0, limit: 20 },
          {
            sort: { field: "sku", direction: "asc" } as unknown as ProductSort,
          },
        ),
      ),
    ).toThrow(ProductQuerySortError);
  });

  it("rechaza una dirección de orden desconocida", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta(
          { offset: 0, limit: 20 },
          {
            sort: { field: "name", direction: "up" } as unknown as ProductSort,
          },
        ),
      ),
    ).toThrow(ProductQuerySortError);
  });

  it("rechaza un filtro de atributo sin opciones ni texto", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta(
          { offset: 0, limit: 20 },
          { filter: { attributes: [{ classificationId: "c-marca" }] } },
        ),
      ),
    ).toThrow(ProductQueryFilterError);
  });

  it("rechaza un filtro con la clasificación vacía", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta(
          { offset: 0, limit: 20 },
          {
            filter: {
              axisValues: [{ classificationId: "  ", optionIds: ["o-x"] }],
            },
          },
        ),
      ),
    ).toThrow(ProductQueryFilterError);
  });

  it("rechaza un filtro con la categoría vacía", () => {
    expect(() =>
      ProductQueryGuard.validQuery(
        consulta({ offset: 0, limit: 20 }, { filter: { categoryId: " " } }),
      ),
    ).toThrow(ProductQueryFilterError);
  });
});
