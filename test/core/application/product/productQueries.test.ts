import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import ProductQueries from "../../../../src/core/application/product/productQueries.js";
import Category from "../../../../src/core/domain/category/category.js";
import ClassificationOption from "../../../../src/core/domain/classification/classificationOption.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";
import { crearAplicaciones, crearProductoConEjes } from "./productFixtures.js";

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
      options: [new ClassificationOption("o1", "Apple")],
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

    categoryRepository.save(new Category("cat-2", "Bebidas", ["c9"]));
    commands.create({
      id: "p-9",
      name: "Agua",
      categoryId: "cat-2",
      sku: "SKU-9",
    });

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
});
