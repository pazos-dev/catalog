import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import CategoryGuard from "../../../../src/core/application/category/categoryGuard.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductGuard from "../../../../src/core/application/product/productGuard.js";
import { SkuInUseError } from "../../../../src/core/application/product/productErrors.js";
import Category from "../../../../src/core/domain/category/category.js";
import { InvalidProductValueError } from "../../../../src/core/domain/product/productErrors.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

describe("ProductGuard", () => {
  const crearRepositorios = () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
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

    classifications.create({
      id: "c1",
      name: "Marca",
      options: [{ id: "o1", name: "La Superiora" }],
    });
    categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    return { categoryRepository, classificationRepository, productRepository };
  };

  it("devuelve el producto guardado y falla cuando no existe", () => {
    const { productRepository } = crearRepositorios();
    const product = new Product(
      "p-1",
      "Asado",
      "cat-1",
      [],
      [new ProductVariant("p-1", "SKU-1")],
    );

    productRepository.save(product);

    expect(ProductGuard.existing(productRepository, "p-1")).toBe(product);
    expect(() => ProductGuard.existing(productRepository, "p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("acepta una clasificación que la categoría declara", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CategoryGuard.existing(categoryRepository, "cat-1");

    expect(() =>
      ProductGuard.validDeclaredClassification(category, "c1"),
    ).not.toThrow();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const { categoryRepository } = crearRepositorios();
    const category = CategoryGuard.existing(categoryRepository, "cat-1");

    expect(() =>
      ProductGuard.validDeclaredClassification(category, "c9"),
    ).toThrow(InvalidProductValueError);
    expect(() =>
      ProductGuard.validDeclaredClassification(category, "c9"),
    ).toThrow("la categoría no declara la clasificación c9");
  });

  it("acepta valores declarados, con texto libre incluido", () => {
    const { classificationRepository } = crearRepositorios();
    const category = new Category("cat-2", "Bebidas", ["c1", "c2"]);

    expect(() =>
      ProductGuard.validDeclaredValues(
        [
          ProductClassificationValue.fromOption("c1", "o1"),
          ProductClassificationValue.fromText("c2", "Punta"),
        ],
        category,
        classificationRepository,
      ),
    ).not.toThrow();
  });

  /** Dos productos: p-1 con dos variantes y p-2 con una sola. */
  const crearProductos = () => [
    new Product(
      "p-1",
      "Asado",
      "cat-1",
      [],
      [
        new ProductVariant("p-1", "SKU-1", [
          ProductClassificationValue.fromOption("c1", "o1"),
        ]),
        new ProductVariant("v-2", "SKU-2", [
          ProductClassificationValue.fromOption("c1", "o2"),
        ]),
      ],
    ),
    new Product(
      "p-2",
      "Milanesa",
      "cat-1",
      [],
      [new ProductVariant("p-2", "SKU-3")],
    ),
  ];

  /** Los productos de prueba, publicados en el repositorio que resuelve el sku. */
  const crearCatalogo = () => {
    const productRepository = new InMemoryProductRepository();

    for (const product of crearProductos()) {
      productRepository.save(product);
    }

    return productRepository;
  };

  it("rechaza un sku que ya usa otro producto", () => {
    const productos = crearCatalogo();
    const validar = () =>
      ProductGuard.validUnusedSkus(productos, ["SKU-1"], null);

    expect(validar).toThrow(SkuInUseError);
    expect(validar).toThrow(
      expect.objectContaining({
        code: "SKU_IN_USE",
        sku: "SKU-1",
        productId: "p-1",
      }),
    );
    expect(validar).toThrow("El sku SKU-1 ya lo usa el producto p-1");
  });

  it("acepta el sku que ya llevan las variantes del propio producto", () => {
    const productos = crearCatalogo();

    expect(() =>
      ProductGuard.validUnusedSkus(productos, ["SKU-2"], "p-1"),
    ).not.toThrow();
  });

  it("acepta un sku que ningún producto usa", () => {
    const productos = crearCatalogo();

    expect(() =>
      ProductGuard.validUnusedSkus(productos, ["SKU-9"], null),
    ).not.toThrow();
  });

  it("rechaza dos valores para la misma clasificación", () => {
    const { categoryRepository, classificationRepository } =
      crearRepositorios();
    const category = CategoryGuard.existing(categoryRepository, "cat-1");

    expect(() =>
      ProductGuard.validDeclaredValues(
        [
          ProductClassificationValue.fromOption("c1", "o1"),
          ProductClassificationValue.fromText("c1", "otra"),
        ],
        category,
        classificationRepository,
      ),
    ).toThrow("la clasificación c1 está repetida");
  });

  it("rechaza el conjunto completo sin aceptar parte", () => {
    const { categoryRepository, classificationRepository } =
      crearRepositorios();
    const category = CategoryGuard.existing(categoryRepository, "cat-1");

    expect(() =>
      ProductGuard.validDeclaredValues(
        [
          ProductClassificationValue.fromText("c1", "ok"),
          ProductClassificationValue.fromText("c2", "mal"),
        ],
        category,
        classificationRepository,
      ),
    ).toThrow(expect.objectContaining({ code: "PRODUCT_VALUE_INVALID" }));
  });
});
