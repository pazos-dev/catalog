import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import {
  ProductQueryFilterError,
  ProductQueryLimitError,
} from "../../../../src/core/application/product/productErrors.js";
import ProductQueries from "../../../../src/core/application/product/productQueries.js";
import Category from "../../../../src/core/domain/category/category.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";
import { crearAplicaciones, crearProductoConEjes } from "./productFixtures.js";

/**
 * Producto con dos ejes de grilla: las variantes se informan como pares
 * [color, talle] y la categoría declara las clasificaciones en el orden pedido.
 */
const crearProductoDeGrilla = (
  variantes: readonly (readonly [string, string])[],
  campos: readonly string[] = ["c-color", "c-talle"],
) => {
  const { categories, classifications, productRepository, queries } =
    crearAplicaciones();

  classifications.create({
    id: "c-color",
    name: "Color",
    options: [
      { id: "o-negro", name: "Negro" },
      { id: "o-azul", name: "Azul" },
      { id: "o-blanco", name: "Blanco" },
    ],
  });
  classifications.create({
    id: "c-talle",
    name: "Talle",
    options: [
      { id: "o-s", name: "S" },
      { id: "o-m", name: "M" },
    ],
  });
  categories.create({
    id: "cat-grilla",
    name: "Remeras",
    classificationFieldIds: campos,
  });
  productRepository.save(
    new Product(
      "p-1",
      "Remera",
      "cat-grilla",
      [],
      variantes.map(
        ([colorId, talleId], index) =>
          new ProductVariant(`v-${index}`, `SKU-${index}`, [
            ProductClassificationValue.fromOption("c-color", colorId),
            ProductClassificationValue.fromOption("c-talle", talleId),
          ]),
      ),
    ),
  );

  return { queries };
};

describe("ProductQueries", () => {
  it("describe el producto con los atributos por nombre de clasificación", () => {
    const { commands, queries } = crearAplicaciones();
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromOption("c1", "o1")],
    });

    expect(queries.describe("p-1")).toEqual({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      attributes: [
        {
          classificationId: "c1",
          classificationName: "Marca",
          value: "La Superiora",
        },
        { classificationId: "c2", classificationName: "Corte", value: null },
      ],
      variants: [{ id: "p-1", sku: "SKU-1", attributes: [] }],
    });
  });

  it("deja en null la clasificación declarada que el producto no informa", () => {
    const { commands, queries } = crearAplicaciones();
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(queries.describe("p-1").attributes).toEqual([
      { classificationId: "c1", classificationName: "Marca", value: null },
      { classificationId: "c2", classificationName: "Corte", value: null },
    ]);
  });

  it("usa el texto libre como valor del atributo", () => {
    const { commands, queries } = crearAplicaciones();
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromText("c2", "Punta de espalda")],
    });

    expect(queries.describe("p-1").attributes).toEqual([
      { classificationId: "c1", classificationName: "Marca", value: null },
      {
        classificationId: "c2",
        classificationName: "Corte",
        value: "Punta de espalda",
      },
    ]);
  });

  it("aplana el producto con los atributos en camelCase", () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const categoryRepository = new InMemoryCategoryRepository();
    const productRepository = new InMemoryProductRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
      categoryRepository,
      productRepository,
    );
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
      productRepository,
    );
    const commands = new ProductCommands(
      categoryRepository,
      classificationRepository,
      productRepository,
    );
    const queries = new ProductQueries(
      categoryRepository,
      classificationRepository,
      productRepository,
    );

    classifications.create({
      id: "c1",
      name: "Marca",
      options: [{ id: "o1", name: "Apple" }],
    });
    classifications.create({ id: "c2", name: "Peso neto" });
    categories.create({
      id: "cat-1",
      name: "pantalla",
      classificationFieldIds: ["c1", "c2"],
    });
    commands.create({
      id: "p-1",
      name: "display Iphon13",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromOption("c1", "o1")],
    });

    expect(queries.flatten("p-1")).toEqual({
      id: "p-1",
      name: "display Iphon13",
      category: "pantalla",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      marca: "Apple",
      pesoNeto: null,
    });
  });

  it("aplana el texto libre y quita los acentos de la llave", () => {
    const { commands, queries, classifications, categories } =
      crearAplicaciones();

    classifications.create({ id: "c3", name: "Tamaño" });
    categories.create({
      id: "cat-2",
      name: "pantalla",
      classificationFieldIds: ["c3"],
    });
    commands.create({
      id: "p-2",
      name: "display Iphon13",
      categoryId: "cat-2",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromText("c3", "6.1 pulgadas")],
    });

    expect(queries.flatten("p-2")).toEqual({
      id: "p-2",
      name: "display Iphon13",
      category: "pantalla",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      tamano: "6.1 pulgadas",
    });
  });

  it("falla con código estable al aplanar un producto inexistente", () => {
    const { queries } = crearAplicaciones();

    expect(() => queries.flatten("p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("falla con código estable al describir un producto inexistente", () => {
    const { queries } = crearAplicaciones();

    expect(() => queries.describe("p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("falla si el repositorio guarda una categoría con una clasificación inexistente", () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new InMemoryProductRepository();
    const queries = new ProductQueries(
      categoryRepository,
      classificationRepository,
      productRepository,
    );

    categoryRepository.save(new Category("cat-2", "Bebidas", ["c9"]));
    // El producto se guarda directo: el alta ya exige que la categoría declare
    // clasificaciones existentes, y acá se prueba la lectura de datos corruptos.
    productRepository.save(
      new Product(
        "p-9",
        "Agua",
        "cat-2",
        [],
        [new ProductVariant("p-9", "SKU-9")],
      ),
    );

    expect(() => queries.describe("p-9")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });

  it("describe las variantes con su sku y sus ejes", () => {
    const { queries } = crearProductoConEjes();

    expect(queries.describe("p-1")).toEqual({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      attributes: [
        {
          classificationId: "c-color",
          classificationName: "Color",
          value: null,
        },
        {
          classificationId: "c-marca",
          classificationName: "Marca",
          value: "Apple",
        },
      ],
      variants: [
        {
          id: "p-1",
          sku: "IPH14-NEGRO",
          attributes: [
            {
              classificationId: "c-color",
              classificationName: "Color",
              value: "Negro",
            },
          ],
        },
        {
          id: "v-2",
          sku: "IPH14-AZUL",
          attributes: [
            {
              classificationId: "c-color",
              classificationName: "Color",
              value: "Azul",
            },
          ],
        },
      ],
    });
  });

  it("aplana la variante con su sku y sus ejes sobre los datos del producto", () => {
    const { queries } = crearProductoConEjes();

    expect(queries.flattenVariant("p-1", "v-2")).toEqual({
      id: "p-1",
      name: "iPhone 14",
      category: "Celulares",
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
      sku: "IPH14-AZUL",
      marca: "Apple",
      color: "Azul",
    });
  });

  it("falla con código estable al aplanar una variante inexistente", () => {
    const { queries } = crearProductoConEjes();

    expect(() => queries.flattenVariant("p-1", "v-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_VARIANT_NOT_FOUND" }),
    );
  });

  it("falla al describir una variante con una clasificación inexistente", () => {
    const { queries, productRepository } = crearProductoConEjes();

    productRepository.save(
      new Product(
        "p-2",
        "iPhone 15",
        "cat-cel",
        [],
        [
          new ProductVariant("p-2", "IPH15-NEGRO", [
            ProductClassificationValue.fromOption("c-9", "o-9"),
          ]),
        ],
      ),
    );

    expect(() => queries.describe("p-2")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });

  it("no informa combinaciones faltantes cuando la grilla está completa", () => {
    const { queries } = crearProductoDeGrilla([
      ["o-negro", "o-s"],
      ["o-negro", "o-m"],
      ["o-azul", "o-s"],
      ["o-azul", "o-m"],
    ]);

    expect(queries.missingCombinations("p-1")).toEqual([]);
  });

  it("informa la combinación que falta con la clasificación y la opción resueltas", () => {
    const { queries } = crearProductoDeGrilla([
      ["o-negro", "o-s"],
      ["o-negro", "o-m"],
      ["o-azul", "o-s"],
    ]);

    expect(queries.missingCombinations("p-1")).toEqual([
      {
        attributes: [
          {
            classificationId: "c-color",
            classificationName: "Color",
            value: "Azul",
          },
          {
            classificationId: "c-talle",
            classificationName: "Talle",
            value: "M",
          },
        ],
      },
    ]);
  });

  it("no informa la opción que la clasificación declara y el producto nunca usó", () => {
    const { queries } = crearProductoDeGrilla([
      ["o-negro", "o-s"],
      ["o-azul", "o-s"],
      ["o-azul", "o-m"],
    ]);

    expect(queries.missingCombinations("p-1")).toEqual([
      {
        attributes: [
          {
            classificationId: "c-color",
            classificationName: "Color",
            value: "Negro",
          },
          {
            classificationId: "c-talle",
            classificationName: "Talle",
            value: "M",
          },
        ],
      },
    ]);
  });

  it("no informa combinaciones cuando la única variante no lleva valores", () => {
    const { commands, queries } = crearAplicaciones();
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(queries.missingCombinations("p-1")).toEqual([]);
  });

  it("ordena los atributos según las clasificaciones que declara la categoría", () => {
    const { queries } = crearProductoDeGrilla(
      [
        ["o-azul", "o-s"],
        ["o-negro", "o-m"],
      ],
      ["c-talle", "c-color"],
    );

    expect(queries.missingCombinations("p-1")).toEqual([
      {
        attributes: [
          {
            classificationId: "c-talle",
            classificationName: "Talle",
            value: "S",
          },
          {
            classificationId: "c-color",
            classificationName: "Color",
            value: "Negro",
          },
        ],
      },
      {
        attributes: [
          {
            classificationId: "c-talle",
            classificationName: "Talle",
            value: "M",
          },
          {
            classificationId: "c-color",
            classificationName: "Color",
            value: "Azul",
          },
        ],
      },
    ]);
  });

  it("falla con código estable al buscar combinaciones faltantes de un producto inexistente", () => {
    const { queries } = crearAplicaciones();

    expect(() => queries.missingCombinations("p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });
});

describe("ProductQueries.search", () => {
  /** Catálogo con dos productos de la misma categoría: iPhone y Funda. */
  const catalogar = () => {
    const aplicaciones = crearProductoConEjes();

    aplicaciones.productRepository.save(
      new Product(
        "p-2",
        "Funda",
        "cat-cel",
        [ProductClassificationValue.fromText("c-marca", "Genérica")],
        [
          new ProductVariant("p-2", "FUNDA-NEGRA", [
            ProductClassificationValue.fromOption("c-color", "o-negro"),
          ]),
        ],
      ),
    );

    return aplicaciones;
  };

  it("devuelve la página con los productos descritos y el total", () => {
    const pagina = catalogar().queries.search();

    expect(pagina.items.map((item) => item.id)).toEqual(["p-2", "p-1"]);
    expect(pagina.total).toBe(2);
    expect(pagina.offset).toBe(0);
    expect(pagina.limit).toBe(20);
  });

  it("respeta la ventana pedida y la informa", () => {
    const pagina = catalogar().queries.search({
      page: { offset: 1, limit: 1 },
    });

    expect(pagina.items.map((item) => item.id)).toEqual(["p-1"]);
    expect(pagina.total).toBe(2);
    expect(pagina.offset).toBe(1);
    expect(pagina.limit).toBe(1);
  });

  it("devuelve la página vacía y el total intacto cuando el offset pasa el total", () => {
    const pagina = catalogar().queries.search({
      page: { offset: 50, limit: 10 },
    });

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(2);
  });

  it("filtra por categoría sin fallar cuando no hay coincidencias", () => {
    const pagina = catalogar().queries.search({
      filter: { categoryId: "cat-otra" },
    });

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(0);
  });

  it("describe los atributos en el orden que declara la categoría", () => {
    const pagina = catalogar().queries.search({ filter: { text: "iphone" } });

    expect(
      pagina.items[0]?.attributes.map((item) => item.classificationId),
    ).toEqual(["c-color", "c-marca"]);
    expect(pagina.items[0]?.attributes.map((item) => item.value)).toEqual([
      null,
      "Apple",
    ]);
  });

  it("deja todas las variantes del producto cuando no se pide poda", () => {
    const pagina = catalogar().queries.search({
      filter: {
        axisValues: [{ classificationId: "c-color", optionIds: ["o-azul"] }],
      },
    });

    expect(pagina.items).toHaveLength(1);
    expect(pagina.items[0]?.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO",
      "IPH14-AZUL",
    ]);
  });

  it("deja solo las variantes que cumplen el eje cuando se pide poda", () => {
    const pagina = catalogar().queries.search({
      filter: {
        axisValues: [{ classificationId: "c-color", optionIds: ["o-azul"] }],
      },
      pruneVariants: true,
    });

    expect(pagina.items.map((item) => item.id)).toEqual(["p-1"]);
    expect(pagina.items[0]?.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-AZUL",
    ]);
  });

  it("no poda nada cuando se pide poda sin filtro de ejes", () => {
    const pagina = catalogar().queries.search({ pruneVariants: true });

    const iphone = pagina.items.find((item) => item.id === "p-1");

    expect(iphone?.variants).toHaveLength(2);
  });

  it("describe igual que describe() cuando no se pide poda", () => {
    const { queries } = catalogar();
    const pagina = queries.search({ filter: { text: "iphone" } });

    expect(pagina.items[0]).toEqual(queries.describe("p-1"));
  });

  it("nunca deja un producto sin variantes al podar", () => {
    const pagina = catalogar().queries.search({
      filter: {
        axisValues: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
      },
      pruneVariants: true,
    });

    expect(pagina.items).toHaveLength(2);
    expect(pagina.items.every((item) => item.variants.length > 0)).toBe(true);
  });

  it("no encuentra nada cuando la clasificación filtrada no la lleva ninguna variante", () => {
    const pagina = catalogar().queries.search({
      filter: {
        axisValues: [{ classificationId: "c-marca", optionIds: ["o-rojo"] }],
      },
    });

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(0);
  });

  it("falla con el error de límite cuando la página pide cero", () => {
    expect(() => catalogar().queries.search({ page: { limit: 0 } })).toThrow(
      ProductQueryLimitError,
    );
  });

  it("falla con el error de filtro cuando no declara criterio", () => {
    expect(() =>
      catalogar().queries.search({
        filter: { attributes: [{ classificationId: "c-marca" }] },
      }),
    ).toThrow(ProductQueryFilterError);
  });
});

describe("ProductQueries.countByCategory", () => {
  it("cuenta los productos por categoría", () => {
    const { queries } = crearProductoConEjes();

    expect(queries.countByCategory()).toEqual([
      { categoryId: "cat-cel", total: 1 },
    ]);
  });
});

describe("ProductQueries.missingVariantCount", () => {
  it("cuenta las combinaciones que faltan en el catálogo", () => {
    const { queries } = crearProductoDeGrilla([
      ["o-negro", "o-s"],
      ["o-azul", "o-m"],
    ]);

    expect(queries.missingCombinations("p-1")).toHaveLength(2);
    expect(queries.missingVariantCount()).toBe(2);
  });

  it("no cuenta nada cuando la grilla está completa", () => {
    const { queries } = crearProductoDeGrilla([
      ["o-negro", "o-s"],
      ["o-negro", "o-m"],
    ]);

    expect(queries.missingVariantCount()).toBe(0);
  });

  it("no cuenta nada en un catálogo sin productos", () => {
    const { queries } = crearAplicaciones();

    expect(queries.missingVariantCount()).toBe(0);
    expect(queries.countByCategory()).toEqual([]);
  });
});
