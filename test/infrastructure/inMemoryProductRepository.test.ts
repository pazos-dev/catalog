import { describe, expect, it } from "vitest";

import Product from "../../src/core/domain/product/product.js";
import type {
  ProductQuery,
  ProductSort,
} from "../../src/core/domain/product/productQuery.js";
import ProductClassificationValue from "../../src/core/domain/product/productValue.js";
import ProductVariant from "../../src/core/domain/product/productVariant.js";
import InMemoryProductRepository from "../../src/infrastructure/inMemoryProductRepository.js";

const ordenPorNombre: ProductSort = { field: "name", direction: "asc" };

/** Consulta mínima: sin filtro, ordenada por nombre y con ventana explícita. */
const consulta = (
  cambios: Partial<ProductQuery> = {},
  ventana: { offset: number; limit: number } = { offset: 0, limit: 10 },
): ProductQuery => ({
  sort: ordenPorNombre,
  page: ventana,
  ...cambios,
});

/** Publica tres productos de dos categorías en el repositorio. */
const catalogar = () => {
  const repository = new InMemoryProductRepository();

  repository.save(
    new Product(
      "p-1",
      "iPhone 14",
      "cat-cel",
      [ProductClassificationValue.fromText("c-marca", "Apple")],
      [
        new ProductVariant("v-negro", "IPH14-NEGRO", [
          ProductClassificationValue.fromOption("c-color", "o-negro"),
        ]),
        new ProductVariant("v-azul", "IPH14-AZUL", [
          ProductClassificationValue.fromOption("c-color", "o-azul"),
        ]),
      ],
    ),
  );
  repository.save(
    new Product(
      "p-2",
      "MacBook Air",
      "cat-comp",
      [ProductClassificationValue.fromText("c-marca", "Apple")],
      [
        new ProductVariant("p-2", "MBA-GRIS", [
          ProductClassificationValue.fromOption("c-color", "o-gris"),
        ]),
      ],
    ),
  );
  repository.save(
    new Product(
      "p-3",
      "Funda",
      "cat-cel",
      [ProductClassificationValue.fromText("c-marca", "Genérica")],
      [
        new ProductVariant("p-3", "FUNDA-NEGRA", [
          ProductClassificationValue.fromOption("c-color", "o-negro"),
        ]),
      ],
    ),
  );

  return repository;
};

const ids = (items: readonly Product[]) => items.map((producto) => producto.id);

describe("InMemoryProductRepository.search", () => {
  it("devuelve la ventana pedida del orden completo", () => {
    const pagina = catalogar().search(consulta({}, { offset: 0, limit: 2 }));

    expect(ids(pagina.items)).toEqual(["p-3", "p-1"]);
  });

  it("cuenta el total de los productos que cumplen, no los de la página", () => {
    const pagina = catalogar().search(consulta({}, { offset: 0, limit: 1 }));

    expect(ids(pagina.items)).toEqual(["p-3"]);
    expect(pagina.total).toBe(3);
  });

  it("continúa la página siguiente con el offset", () => {
    const pagina = catalogar().search(consulta({}, { offset: 2, limit: 2 }));

    expect(ids(pagina.items)).toEqual(["p-2"]);
    expect(pagina.total).toBe(3);
  });

  it("devuelve la página vacía y el total intacto cuando el offset pasa el total", () => {
    const pagina = catalogar().search(consulta({}, { offset: 99, limit: 10 }));

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(3);
  });

  it("filtra por categoría", () => {
    const pagina = catalogar().search(
      consulta({ filter: { categoryId: "cat-cel" } }),
    );

    expect(ids(pagina.items)).toEqual(["p-3", "p-1"]);
    expect(pagina.total).toBe(2);
  });

  it("filtra por un atributo descriptivo del producto", () => {
    const pagina = catalogar().search(
      consulta({
        filter: {
          attributes: [{ classificationId: "c-marca", text: "Apple" }],
        },
      }),
    );

    expect(ids(pagina.items)).toEqual(["p-1", "p-2"]);
  });

  it("filtra por eje: entra el producto con alguna variante que coincide", () => {
    const pagina = catalogar().search(
      consulta({
        filter: {
          axisValues: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
        },
      }),
    );

    expect(ids(pagina.items)).toEqual(["p-3", "p-1"]);
  });

  it("combina atributo y eje con AND", () => {
    const pagina = catalogar().search(
      consulta({
        filter: {
          attributes: [{ classificationId: "c-marca", text: "Apple" }],
          axisValues: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
        },
      }),
    );

    expect(ids(pagina.items)).toEqual(["p-1"]);
  });

  it("filtra por texto del nombre sin distinguir mayúsculas", () => {
    const pagina = catalogar().search(consulta({ filter: { text: "IPHONE" } }));

    expect(ids(pagina.items)).toEqual(["p-1"]);
  });

  it("filtra por texto contra el sku de una variante aunque el nombre no lo tenga", () => {
    const pagina = catalogar().search(consulta({ filter: { text: "iph14" } }));

    expect(ids(pagina.items)).toEqual(["p-1"]);
  });

  it("ordena por nombre descendente", () => {
    const pagina = catalogar().search(
      consulta({ sort: { field: "name", direction: "desc" } }),
    );

    expect(ids(pagina.items)).toEqual(["p-2", "p-1", "p-3"]);
  });

  it("devuelve un arreglo nuevo en cada consulta", () => {
    const repository = catalogar();
    const primera = repository.search(consulta());
    const segunda = repository.search(consulta());

    expect(segunda.items).not.toBe(primera.items);
    expect(segunda.items).toHaveLength(3);
  });
});

describe("InMemoryProductRepository.findOwnersOfSkus", () => {
  it("devuelve el producto dueño del sku de una variante", () => {
    expect(ids(catalogar().findOwnersOfSkus(["IPH14-AZUL"]))).toEqual(["p-1"]);
  });

  it("devuelve el producto aunque el sku no sea de la variante base", () => {
    expect(ids(catalogar().findOwnersOfSkus(["FUNDA-NEGRA"]))).toEqual(["p-3"]);
  });

  it("no repite el producto cuando el lote trae dos skus suyos", () => {
    expect(
      ids(catalogar().findOwnersOfSkus(["IPH14-NEGRO", "IPH14-AZUL"])),
    ).toEqual(["p-1"]);
  });

  it("devuelve la lista vacía cuando nadie lleva esos skus", () => {
    expect(catalogar().findOwnersOfSkus(["NO-EXISTE"])).toEqual([]);
  });

  it("deja de encontrar el sku cuando el producto se elimina", () => {
    const repository = catalogar();
    const previo = repository.findById("p-3");

    if (previo === null) {
      throw new Error("el catálogo de prueba debe tener p-3");
    }

    repository.removeIfUnchanged(previo);

    expect(repository.findOwnersOfSkus(["FUNDA-NEGRA"])).toEqual([]);
  });
});

describe("InMemoryProductRepository.search por fecha de creación", () => {
  /** Tres productos con fechas conocidas, guardados fuera de orden. */
  const catalogarConFechas = () => {
    const repository = new InMemoryProductRepository();
    const fechas = [
      "2024-03-01T10:00:00.000Z",
      "2024-01-15T10:00:00.000Z",
      "2024-02-01T10:00:00.000Z",
    ];

    ["p-1", "p-2", "p-3"].forEach((id, indice) => {
      repository.save(
        new Product(
          id,
          `Producto ${id}`,
          "cat-1",
          [],
          [new ProductVariant(id, `SKU-${id}`)],
          fechas[indice],
        ),
      );
    });

    return repository;
  };

  it("ordena por fecha ascendente", () => {
    const pagina = catalogarConFechas().search(
      consulta({ sort: { field: "createdAt", direction: "asc" } }),
    );

    expect(ids(pagina.items)).toEqual(["p-2", "p-3", "p-1"]);
  });

  it("ordena por fecha descendente", () => {
    const pagina = catalogarConFechas().search(
      consulta({ sort: { field: "createdAt", direction: "desc" } }),
    );

    expect(ids(pagina.items)).toEqual(["p-1", "p-3", "p-2"]);
  });
});

describe("InMemoryProductRepository.countByCategory", () => {
  it("cuenta los productos de cada categoría", () => {
    expect(catalogar().countByCategory()).toEqual([
      { categoryId: "cat-cel", total: 2 },
      { categoryId: "cat-comp", total: 1 },
    ]);
  });

  it("devuelve la lista vacía cuando no hay productos", () => {
    expect(new InMemoryProductRepository().countByCategory()).toEqual([]);
  });
});

describe("InMemoryProductRepository.search por fecha de modificación", () => {
  it("ordena por la última escritura, no por la creación", () => {
    const repository = new InMemoryProductRepository();

    repository.save(
      new Product(
        "p-1",
        "Primero",
        "cat-1",
        [],
        [new ProductVariant("p-1", "SKU-1")],
        "2024-01-01T10:00:00.000Z",
        "2024-03-01T10:00:00.000Z",
      ),
    );
    repository.save(
      new Product(
        "p-2",
        "Segundo",
        "cat-1",
        [],
        [new ProductVariant("p-2", "SKU-2")],
        "2024-02-01T10:00:00.000Z",
        "2024-02-15T10:00:00.000Z",
      ),
    );

    const pagina = repository.search(
      consulta({ sort: { field: "updatedAt", direction: "asc" } }),
    );

    expect(ids(pagina.items)).toEqual(["p-2", "p-1"]);
  });
});
