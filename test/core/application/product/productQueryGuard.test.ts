import { describe, expect, it } from "vitest";

import type { SearchProductsInput } from "../../../../src/core/application/product/dto/productDtos.js";
import {
  ProductQueryFilterError,
  ProductQueryLimitError,
  ProductQueryOffsetError,
  ProductQuerySortError,
} from "../../../../src/core/application/product/productErrors.js";
import ProductQueryGuard from "../../../../src/core/application/product/productQueryGuard.js";
import type { ProductSort } from "../../../../src/core/domain/product/productQuery.js";

describe("ProductQueryGuard.query", () => {
  it("compone la primera página con el orden por defecto", () => {
    const consulta = ProductQueryGuard.query({});

    expect(consulta.page).toEqual({ offset: 0, limit: 20 });
    expect(consulta.sort).toEqual({ field: "name", direction: "asc" });
    expect(consulta.filter).toBeUndefined();
  });

  it("respeta el offset y el límite pedidos", () => {
    const consulta = ProductQueryGuard.query({
      page: { offset: 40, limit: 10 },
    });

    expect(consulta.page).toEqual({ offset: 40, limit: 10 });
  });

  it("conserva el filtro y el orden recibidos", () => {
    const filter = {
      categoryId: "cat-cel",
      attributes: [{ classificationId: "c-marca", optionIds: ["o-apple"] }],
    };

    const consulta = ProductQueryGuard.query({
      filter,
      sort: { field: "id", direction: "desc" },
    });

    expect(consulta.filter).toEqual(filter);
    expect(consulta.sort).toEqual({ field: "id", direction: "desc" });
  });

  it("acepta el límite máximo", () => {
    expect(() =>
      ProductQueryGuard.query({ page: { limit: 100 } }),
    ).not.toThrow();
  });

  it("rechaza un offset negativo", () => {
    expect(() => ProductQueryGuard.query({ page: { offset: -1 } })).toThrow(
      ProductQueryOffsetError,
    );
  });

  it("rechaza un offset no entero", () => {
    expect(() => ProductQueryGuard.query({ page: { offset: 1.5 } })).toThrow(
      ProductQueryOffsetError,
    );
  });

  it("rechaza un límite cero", () => {
    expect(() => ProductQueryGuard.query({ page: { limit: 0 } })).toThrow(
      ProductQueryLimitError,
    );
  });

  it("rechaza un límite mayor al tope de la página", () => {
    expect(() => ProductQueryGuard.query({ page: { limit: 101 } })).toThrow(
      "El límite 101 de la página debe estar entre 1 y 100",
    );
  });

  it("rechaza un campo de orden desconocido", () => {
    const sort = { field: "sku", direction: "asc" } as unknown as ProductSort;

    expect(() => ProductQueryGuard.query({ sort })).toThrow(
      ProductQuerySortError,
    );
  });

  it("rechaza una dirección de orden desconocida", () => {
    const sort = { field: "name", direction: "up" } as unknown as ProductSort;

    expect(() => ProductQueryGuard.query({ sort })).toThrow(
      ProductQuerySortError,
    );
  });

  it("rechaza un filtro de atributo sin opciones ni texto", () => {
    expect(() =>
      ProductQueryGuard.query({
        filter: { attributes: [{ classificationId: "c-marca" }] },
      }),
    ).toThrow(ProductQueryFilterError);
  });

  it("rechaza un filtro con la clasificación vacía", () => {
    expect(() =>
      ProductQueryGuard.query({
        filter: {
          axisValues: [{ classificationId: "  ", optionIds: ["o-x"] }],
        },
      }),
    ).toThrow(ProductQueryFilterError);
  });

  it("rechaza un filtro con la categoría vacía", () => {
    expect(() =>
      ProductQueryGuard.query({ filter: { categoryId: " " } }),
    ).toThrow(ProductQueryFilterError);
  });

  it("acepta un filtro de texto libre sin opciones", () => {
    expect(() =>
      ProductQueryGuard.query({
        filter: {
          attributes: [{ classificationId: "c-modelo", text: "Réflex" }],
        },
      }),
    ).not.toThrow();
  });

  it("acepta un texto de búsqueda en blanco como ausencia de restricción", () => {
    const consulta = ProductQueryGuard.query({
      filter: { text: "   " },
    } as SearchProductsInput);

    expect(consulta.filter?.text).toBe("   ");
  });
});
