import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import { CategoryNotFoundError } from "../../../../src/core/application/category/categoryErrors.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import Classification from "../../../../src/core/domain/classification/classification.js";
import {
  ClassificationNotFoundError,
  UnknownClassificationOptionError,
} from "../../../../src/core/application/classification/classificationErrors.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import ProductQueries from "../../../../src/core/application/product/productQueries.js";
import {
  ConcurrentProductModificationError,
  ProductNotFoundError,
  ProductVariantNotFoundError,
  SkuInUseError,
  SkuPolicyExhaustedError,
} from "../../../../src/core/application/product/productErrors.js";
import type { SkuPolicy } from "../../../../src/core/application/product/skuPolicy.js";
import Product from "../../../../src/core/domain/product/product.js";
import {
  InvalidProductError,
  InvalidProductValueError,
  InvalidProductVariantError,
} from "../../../../src/core/domain/product/productErrors.js";
import ProductRepository from "../../../../src/core/domain/product/productRepository.js";
import type {
  ProductCategoryCount,
  ProductPage,
  ProductQuery,
} from "../../../../src/core/domain/product/productQuery.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";
import {
  crearAplicaciones,
  crearAplicacionesConVariantes,
  crearProductoConEjes,
} from "./productFixtures.js";

/** Valores de clasificación como tuplas comparables. */
const describirValores = (values: readonly ProductClassificationValue[]) =>
  values.map((value) => [value.classificationId, value.optionId, value.text]);

describe("ProductCommands", () => {
  it("crea el producto y lo deja guardado", () => {
    const { commands, queries } = crearAplicaciones();
    const product = commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(queries.find("p-1")).toBe(product);
    expect(product.values).toEqual([]);
  });

  it("genera el id cuando el llamador no lo informa y la variante base lo reutiliza", () => {
    const { commands, queries } = crearAplicaciones();
    const product = commands.create({
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(product.id).not.toBe("");
    expect(product.variants.map((variant) => variant.id)).toEqual([product.id]);
    expect(queries.find(product.id)).toBe(product);
  });

  it("genera ids distintos en creaciones consecutivas", () => {
    const { commands } = crearAplicaciones();

    const primera = commands.create({
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });
    const segunda = commands.create({
      name: "Milanesa",
      categoryId: "cat-1",
      sku: "SKU-2",
    });

    expect(primera.id).not.toBe(segunda.id);
  });

  it("rechaza un id de producto vacío en lugar de generarlo", () => {
    const { commands, productRepository } = crearAplicaciones();
    const crear = () =>
      commands.create({
        id: "",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
      });

    // La variante base se construye primero y rechaza el id vacío con su error.
    expect(crear).toThrow(InvalidProductVariantError);
    expect(crear).toThrow("el id no puede estar vacío");
    expect(productRepository.findAll()).toHaveLength(0);
  });

  it("acepta una opción declarada por su clasificación", () => {
    const { commands } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c1", "o1");

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).not.toThrow();
  });

  it("acepta texto libre", () => {
    const { commands } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c2", "Punta de espalda");

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).not.toThrow();
  });

  it("rechaza una categoría inexistente sin guardar el producto", () => {
    const { commands, queries } = crearAplicaciones();

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-9",
        sku: "SKU-1",
      }),
    ).toThrow(CategoryNotFoundError);
    expect(queries.find("p-1")).toBeNull();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const { commands, queries } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c9", "algo");

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).toThrow("la categoría no declara la clasificación c9");
    expect(queries.find("p-1")).toBeNull();
  });

  it("rechaza una opción que la clasificación no declara", () => {
    const { commands, queries } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c2", "o9");

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).toThrow(UnknownClassificationOptionError);
    expect(queries.find("p-1")).toBeNull();
  });

  it("publica un código estable para la opción desconocida", () => {
    const { commands } = crearAplicaciones();

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [ProductClassificationValue.fromOption("c2", "o9")],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_OPTION_NOT_FOUND" }),
    );
  });

  it("crea la variante base con el sku informado", () => {
    const { commands } = crearAplicaciones();
    const product = commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "CAR-ASADO-01",
    });

    expect(product.variants).toHaveLength(1);

    const [base] = product.variants;

    expect(base?.id).toBe("p-1");
    expect(base?.sku).toBe("CAR-ASADO-01");
    expect(base?.values).toEqual([]);
  });

  it("rechaza un sku en blanco sin guardar el producto", () => {
    const { commands, queries } = crearAplicaciones();

    expect(() =>
      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "  ",
      }),
    ).toThrow("el sku no puede estar vacío");
    expect(queries.find("p-1")).toBeNull();
  });

  it("rechaza un sku que ya usa otro producto sin guardar el nuevo", () => {
    const { commands, queries, productRepository } = crearAplicaciones();

    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    const crear = () =>
      commands.create({
        id: "p-2",
        name: "Milanesa",
        categoryId: "cat-1",
        sku: "SKU-1",
      });

    expect(crear).toThrow(SkuInUseError);
    expect(crear).toThrow(
      expect.objectContaining({
        code: "SKU_IN_USE",
        sku: "SKU-1",
        productId: "p-1",
      }),
    );
    expect(crear).toThrow("El sku SKU-1 ya lo usa el producto p-1");
    expect(queries.find("p-2")).toBeNull();
    expect(productRepository.findAll()).toHaveLength(1);
  });

  it("permite que dos productos convivan con skus distintos", () => {
    const { commands, queries, productRepository } = crearAplicaciones();

    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });
    commands.create({
      id: "p-2",
      name: "Milanesa",
      categoryId: "cat-1",
      sku: "SKU-2",
    });

    expect(queries.find("p-1")?.variants.map((variant) => variant.sku)).toEqual(
      ["SKU-1"],
    );
    expect(queries.find("p-2")?.variants.map((variant) => variant.sku)).toEqual(
      ["SKU-2"],
    );
    expect(productRepository.findAll()).toHaveLength(2);
  });

  /** Repositorio con una lectura atrasada: otra escritura ya reemplazó el producto. */
  class RepositorioConLecturaVieja extends ProductRepository {
    constructor(
      private readonly _repository: InMemoryProductRepository,
      private readonly _viejo: Product,
    ) {
      super();
    }

    override findById(id: string): Product | null {
      return id === this._viejo.id
        ? this._viejo
        : this._repository.findById(id);
    }

    override search(query: ProductQuery): ProductPage {
      return this._repository.search(query);
    }

    override findOwnersOfSkus(skus: readonly string[]): readonly Product[] {
      return this._repository.findOwnersOfSkus(skus);
    }

    override countByCategory(): readonly ProductCategoryCount[] {
      return this._repository.countByCategory();
    }

    override existsUsingCategory(categoryId: string): boolean {
      return this._repository.existsUsingCategory(categoryId);
    }

    override firstUsedOption(
      classificationId: string,
      optionIds: readonly string[],
    ): string | null {
      return this._repository.firstUsedOption(classificationId, optionIds);
    }

    override save(product: Product): void {
      this._repository.save(product);
    }

    override saveIfUnchanged(previous: Product, next: Product): boolean {
      return this._repository.saveIfUnchanged(previous, next);
    }

    override removeIfUnchanged(previous: Product): boolean {
      return this._repository.removeIfUnchanged(previous);
    }
  }

  /** Producto leído antes de que otra escritura guardara una tercera variante. */
  const crearProductoConLecturaVieja = () => {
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

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        { id: "o-negro", name: "Negro" },
        { id: "o-azul", name: "Azul" },
        { id: "o-blanco", name: "Blanco" },
        { id: "o-verde", name: "Verde" },
      ],
    });
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color"],
    });

    const variante = (id: string, sku: string, optionId: string) =>
      new ProductVariant(id, sku, [
        ProductClassificationValue.fromOption("c-color", optionId),
      ]);

    const viejo = new Product(
      "p-1",
      "iPhone 14",
      "cat-cel",
      [],
      [
        variante("p-1", "IPH14-NEGRO", "o-negro"),
        variante("v-2", "IPH14-AZUL", "o-azul"),
      ],
    );
    const actual = new Product(
      "p-1",
      "iPhone 14",
      "cat-cel",
      [],
      [
        variante("p-1", "IPH14-NEGRO", "o-negro"),
        variante("v-2", "IPH14-AZUL", "o-azul"),
        variante("v-3", "IPH14-VERDE", "o-verde"),
      ],
    );

    productRepository.save(actual);

    const commands = new ProductCommands(
      categoryRepository,
      classificationRepository,
      new RepositorioConLecturaVieja(productRepository, viejo),
    );

    return { commands, productRepository, actual };
  };

  it("actualiza el nombre y conserva los valores del producto", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.update("p-1", { name: "iPhone 15" });

    expect(product.name).toBe("iPhone 15");
    expect(describirValores(product.values)).toEqual([
      ["c-marca", null, "Apple"],
    ]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("reemplaza los valores que describen el producto", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.update("p-1", {
      values: [ProductClassificationValue.fromText("c-marca", "Samsung")],
    });

    expect(product.name).toBe("iPhone 14");
    expect(describirValores(product.values)).toEqual([
      ["c-marca", null, "Samsung"],
    ]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("rechaza una clasificación que la categoría no declara al actualizar", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const actualizar = () =>
      commands.update("p-1", {
        values: [ProductClassificationValue.fromText("c-9", "algo")],
      });

    expect(actualizar).toThrow(InvalidProductValueError);
    expect(actualizar).toThrow("la categoría no declara la clasificación c-9");
    expect(
      describirValores(productRepository.findById("p-1")?.values ?? []),
    ).toEqual([["c-marca", null, "Apple"]]);
  });

  it("rechaza mover al producto una clasificación que sus variantes ya llevan", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const actualizar = () =>
      commands.update("p-1", {
        values: [ProductClassificationValue.fromOption("c-color", "o-negro")],
      });

    expect(actualizar).toThrow(InvalidProductValueError);
    expect(actualizar).toThrow(
      "la clasificación c-color no puede estar en el producto y en sus variantes",
    );
    expect(
      describirValores(productRepository.findById("p-1")?.values ?? []),
    ).toEqual([["c-marca", null, "Apple"]]);
  });

  it("falla con código PRODUCT_NOT_FOUND al actualizar un producto inexistente", () => {
    const { commands } = crearProductoConEjes();
    const actualizar = () => commands.update("p-9", { name: "Nada" });

    expect(actualizar).toThrow(ProductNotFoundError);
    expect(actualizar).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("rechaza actualizar un producto cuando el guardado cambió", () => {
    const { commands, productRepository, actual } =
      crearProductoConLecturaVieja();
    const actualizar = () => commands.update("p-1", { name: "iPhone 15" });

    expect(actualizar).toThrow(ConcurrentProductModificationError);
    expect(actualizar).toThrow(
      expect.objectContaining({ code: "PRODUCT_CONCURRENT_MODIFICATION" }),
    );
    expect(productRepository.findById("p-1")).toBe(actual);
    expect(productRepository.findById("p-1")?.name).toBe("iPhone 14");
  });

  it("rechaza actualizar una variante con el sku de otro producto", () => {
    const { commands, productRepository } = crearProductoConEjes();

    commands.create({
      id: "p-2",
      name: "Otro",
      categoryId: "cat-cel",
      sku: "OTRO-SKU",
    });

    const actualizar = () =>
      commands.updateVariant("p-1", "v-2", { sku: "OTRO-SKU" });

    expect(actualizar).toThrow(SkuInUseError);
    expect(actualizar).toThrow(
      expect.objectContaining({
        code: "SKU_IN_USE",
        sku: "OTRO-SKU",
        productId: "p-2",
      }),
    );
    expect(
      productRepository.findById("p-1")?.variants.map((variant) => variant.sku),
    ).toEqual(["IPH14-NEGRO", "IPH14-AZUL"]);
  });

  it("conserva el sku propio al actualizar una variante del mismo producto", () => {
    const { commands, productRepository } = crearProductoConEjes();

    expect(() =>
      commands.updateVariant("p-1", "p-1", { sku: "IPH14-NEGRO" }),
    ).not.toThrow();
    expect(
      productRepository.findById("p-1")?.variants.map((variant) => variant.sku),
    ).toEqual(["IPH14-NEGRO", "IPH14-AZUL"]);
  });

  it("reemplaza el sku provisional de la variante por el definitivo", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.updateVariant("p-1", "v-2", {
      sku: "BRR-IPH14-AZUL",
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO",
      "BRR-IPH14-AZUL",
    ]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("reemplaza los ejes de la variante", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.updateVariant("p-1", "v-2", {
      values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
    });
    const variante = product.variants[1];

    expect(describirValores(variante?.values ?? [])).toEqual([
      ["c-color", "o-blanco", null],
    ]);
    expect(variante?.sku).toBe("IPH14-AZUL");
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("rechaza una combinación de ejes repetida al actualizar la variante", () => {
    const { commands } = crearProductoConEjes();
    const actualizar = () =>
      commands.updateVariant("p-1", "v-2", {
        values: [ProductClassificationValue.fromOption("c-color", "o-negro")],
      });

    expect(actualizar).toThrow(InvalidProductVariantError);
    expect(actualizar).toThrow(
      "la combinación de ejes de la variante v-2 está repetida",
    );
  });

  it("rechaza un sku que ya usa otra variante del producto", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const actualizar = () =>
      commands.updateVariant("p-1", "v-2", { sku: "IPH14-NEGRO" });

    expect(actualizar).toThrow(InvalidProductVariantError);
    expect(actualizar).toThrow("el sku IPH14-NEGRO está repetido");
    expect(
      productRepository.findById("p-1")?.variants.map((variant) => variant.sku),
    ).toEqual(["IPH14-NEGRO", "IPH14-AZUL"]);
  });

  it("falla con código PRODUCT_VARIANT_NOT_FOUND al actualizar una variante inexistente", () => {
    const { commands } = crearProductoConEjes();
    const actualizar = () =>
      commands.updateVariant("p-1", "v-9", { sku: "BRR-IPH14-VERDE" });

    expect(actualizar).toThrow(ProductVariantNotFoundError);
    expect(actualizar).toThrow(
      expect.objectContaining({ code: "PRODUCT_VARIANT_NOT_FOUND" }),
    );
  });

  it("falla con código PRODUCT_NOT_FOUND al actualizar una variante de un producto inexistente", () => {
    const { commands } = crearProductoConEjes();
    const actualizar = () =>
      commands.updateVariant("p-9", "v-2", { sku: "BRR-IPH14-AZUL" });

    expect(actualizar).toThrow(ProductNotFoundError);
    expect(actualizar).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("rechaza actualizar una variante cuando el producto guardado cambió", () => {
    const { commands, productRepository, actual } =
      crearProductoConLecturaVieja();
    const actualizar = () =>
      commands.updateVariant("p-1", "v-2", { sku: "BRR-IPH14-AZUL" });

    expect(actualizar).toThrow(ConcurrentProductModificationError);
    expect(productRepository.findById("p-1")).toBe(actual);
    expect(
      productRepository.findById("p-1")?.variants.map((variant) => variant.sku),
    ).toEqual(["IPH14-NEGRO", "IPH14-AZUL", "IPH14-VERDE"]);
  });

  it("elimina la variante y guarda el producto", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.removeVariant("p-1", "v-2");

    expect(product.variants.map((variant) => variant.id)).toEqual(["p-1"]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("se niega a eliminar la última variante del producto", () => {
    const { commands, productRepository } = crearAplicaciones();

    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    const eliminar = () => commands.removeVariant("p-1", "p-1");

    expect(eliminar).toThrow(InvalidProductError);
    expect(eliminar).toThrow("el producto debe tener al menos una variante");
    expect(productRepository.findById("p-1")?.variants).toHaveLength(1);
  });

  it("falla con código PRODUCT_VARIANT_NOT_FOUND al eliminar una variante inexistente", () => {
    const { commands } = crearProductoConEjes();
    const eliminar = () => commands.removeVariant("p-1", "v-9");

    expect(eliminar).toThrow(ProductVariantNotFoundError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "PRODUCT_VARIANT_NOT_FOUND" }),
    );
  });

  it("rechaza eliminar una variante cuando el producto guardado cambió", () => {
    const { commands, productRepository, actual } =
      crearProductoConLecturaVieja();
    const eliminar = () => commands.removeVariant("p-1", "v-2");

    expect(eliminar).toThrow(ConcurrentProductModificationError);
    expect(productRepository.findById("p-1")).toBe(actual);
    expect(productRepository.findById("p-1")?.variants).toHaveLength(3);
  });

  it("elimina el producto y deja de encontrarse", () => {
    const { commands, queries } = crearProductoConEjes();

    commands.remove("p-1");

    expect(queries.find("p-1")).toBeNull();
  });

  it("falla con código PRODUCT_NOT_FOUND al eliminar un producto inexistente", () => {
    const { commands } = crearProductoConEjes();
    const eliminar = () => commands.remove("p-9");

    expect(eliminar).toThrow(ProductNotFoundError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("rechaza eliminar el producto cuando el guardado cambió", () => {
    const { commands, productRepository, actual } =
      crearProductoConLecturaVieja();
    const eliminar = () => commands.remove("p-1");

    expect(eliminar).toThrow(ConcurrentProductModificationError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "PRODUCT_CONCURRENT_MODIFICATION" }),
    );
    expect(productRepository.findById("p-1")).toBe(actual);
  });

  describe("create con clasificaciones que varían", () => {
    it("materializa el cartesiano de las clasificaciones que varían", () => {
      const { commands, productRepository } = crearAplicacionesConVariantes();

      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
        values: [ProductClassificationValue.fromText("c-marca", "Apple")],
      });

      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1:o-negro+o-128",
        "p-1:o-negro+o-256",
        "p-1:o-blanco+o-128",
        "p-1:o-blanco+o-256",
      ]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-NEGRO-128",
        "IPH14-NEGRO-256",
        "IPH14-BLANCO-128",
        "IPH14-BLANCO-256",
      ]);
      expect(
        product.variants.map((variant) => describirValores(variant.values)),
      ).toEqual([
        [
          ["c-color", "o-negro", null],
          ["c-memoria", "o-128", null],
        ],
        [
          ["c-color", "o-negro", null],
          ["c-memoria", "o-256", null],
        ],
        [
          ["c-color", "o-blanco", null],
          ["c-memoria", "o-128", null],
        ],
        [
          ["c-color", "o-blanco", null],
          ["c-memoria", "o-256", null],
        ],
      ]);
      expect(describirValores(product.values)).toEqual([
        ["c-marca", null, "Apple"],
      ]);
      expect(productRepository.findById("p-1")).toBe(product);
    });

    it("crea una variante por opción cuando una sola clasificación varía", () => {
      const { commands } = crearAplicacionesConVariantes({
        classificationFieldIds: ["c-color", "c-marca"],
      });

      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-NEGRO",
        "IPH14-BLANCO",
      ]);
      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1:o-negro",
        "p-1:o-blanco",
      ]);
    });

    it("respeta el orden en que la categoría declara las clasificaciones", () => {
      const { commands } = crearAplicacionesConVariantes({
        classificationFieldIds: ["c-memoria", "c-color", "c-marca"],
      });

      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
      });

      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1:o-128+o-negro",
        "p-1:o-128+o-blanco",
        "p-1:o-256+o-negro",
        "p-1:o-256+o-blanco",
      ]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-128-NEGRO",
        "IPH14-128-BLANCO",
        "IPH14-256-NEGRO",
        "IPH14-256-BLANCO",
      ]);
    });

    it("no crea variantes con una clasificación que no declara variar", () => {
      const { commands, classifications, categories } =
        crearAplicacionesConVariantes({ classificationFieldIds: [] });
      classifications.create({
        id: "c-talle",
        name: "Talle",
        options: [
          { id: "o-s", name: "S" },
          { id: "o-m", name: "M" },
        ],
      });
      categories.update("cat-cel", { classificationFieldIds: ["c-talle"] });

      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
      });

      expect(product.variants).toHaveLength(1);
      expect(product.variants[0]?.id).toBe("p-1");
      expect(product.variants[0]?.sku).toBe("IPH14");
      expect(product.variants[0]?.values).toEqual([]);
    });

    it("genera el id del producto una vez y lo usa en cada variante", () => {
      const { commands } = crearAplicacionesConVariantes({
        classificationFieldIds: ["c-color"],
      });

      const product = commands.create({
        name: "iPhone 14",
        categoryId: "cat-cel",
      });

      expect(product.variants.map((variant) => variant.id)).toEqual([
        `${product.id}:o-negro`,
        `${product.id}:o-blanco`,
      ]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "BRR-IPHONE-14-NEGRO",
        "BRR-IPHONE-14-BLANCO",
      ]);
    });

    it("compone cada sku desde el semilla que compone la política", () => {
      const { commands } = crearAplicacionesConVariantes({
        classificationFieldIds: ["c-color"],
        skuPolicy: () => "SEM",
      });

      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "SEM-NEGRO",
        "SEM-BLANCO",
      ]);
    });

    it("rechaza el alta cuando un sku compuesto ya lo usa otro producto", () => {
      const { commands, categories, productRepository } =
        crearAplicacionesConVariantes();
      categories.create({ id: "cat-simple", name: "Simples" });
      commands.create({
        id: "p-2",
        name: "Otro",
        categoryId: "cat-simple",
        sku: "IPH14-NEGRO-128",
      });

      const crear = () =>
        commands.create({
          id: "p-1",
          name: "iPhone 14",
          categoryId: "cat-cel",
          sku: "IPH14",
        });

      expect(crear).toThrow(SkuInUseError);
      expect(crear).toThrow(
        expect.objectContaining({
          code: "SKU_IN_USE",
          sku: "IPH14-NEGRO-128",
          productId: "p-2",
        }),
      );
      expect(productRepository.findById("p-1")).toBeNull();
      expect(productRepository.findAll()).toHaveLength(1);
    });

    it("rechaza describir con un valor una clasificación que varía", () => {
      const { commands, productRepository } = crearAplicacionesConVariantes();

      const crear = () =>
        commands.create({
          id: "p-1",
          name: "iPhone 14",
          categoryId: "cat-cel",
          sku: "IPH14",
          values: [ProductClassificationValue.fromOption("c-color", "o-negro")],
        });

      expect(crear).toThrow(InvalidProductValueError);
      expect(crear).toThrow(
        "la clasificación c-color no puede estar en el producto y en sus variantes",
      );
      expect(productRepository.findAll()).toHaveLength(0);
    });

    it("no guarda nada cuando dos opciones componen el mismo sku", () => {
      const { commands, classifications, categories, productRepository } =
        crearAplicacionesConVariantes({ classificationFieldIds: [] });
      classifications.create({
        id: "c-acabado",
        name: "Acabado",
        options: [
          { id: "o-a", name: "Negro" },
          { id: "o-b", name: "NEGRO" },
        ],
        varies: true,
      });
      categories.update("cat-cel", { classificationFieldIds: ["c-acabado"] });

      const crear = () =>
        commands.create({
          id: "p-1",
          name: "iPhone 14",
          categoryId: "cat-cel",
          sku: "IPH14",
        });

      expect(crear).toThrow(InvalidProductVariantError);
      expect(crear).toThrow("el sku IPH14-NEGRO está repetido");
      expect(productRepository.findById("p-1")).toBeNull();
    });
  });

  describe("refreshVariants", () => {
    /** Producto de cuatro variantes: color por memoria, con la marca descripta. */
    const crearProductoConVariantes = (commands: ProductCommands) =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
        values: [ProductClassificationValue.fromText("c-marca", "Apple")],
      });

    const coloresConVerde = [
      { id: "o-negro", name: "Negro" },
      { id: "o-blanco", name: "Blanco" },
      { id: "o-verde", name: "Verde" },
    ];

    it("agrega sólo las combinaciones que faltan cuando una clasificación suma una opción", () => {
      const { commands, classifications, productRepository } =
        crearAplicacionesConVariantes();
      const creado = crearProductoConVariantes(commands);

      classifications.update("c-color", { options: coloresConVerde });

      const product = commands.refreshVariants("p-1");

      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1:o-negro+o-128",
        "p-1:o-negro+o-256",
        "p-1:o-blanco+o-128",
        "p-1:o-blanco+o-256",
        "p-1:o-verde+o-128",
        "p-1:o-verde+o-256",
      ]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-NEGRO-128",
        "IPH14-NEGRO-256",
        "IPH14-BLANCO-128",
        "IPH14-BLANCO-256",
        "IPH14-VERDE-128",
        "IPH14-VERDE-256",
      ]);
      expect(product.variants[0]).toBe(creado.variants[0]);
      expect(product.variants.slice(0, 4)).toEqual(creado.variants);
      expect(product.createdAt).toBe(creado.createdAt);
      expect(product.values).toBe(creado.values);
      expect(productRepository.findById("p-1")).toBe(product);
    });

    it("conserva las variantes existentes aunque sus ids no sean los compuestos", () => {
      const { commands, classifications, productRepository } =
        crearAplicacionesConVariantes({
          classificationFieldIds: ["c-color", "c-marca"],
        });
      classifications.update("c-color", { options: coloresConVerde });
      productRepository.save(
        new Product(
          "p-1",
          "iPhone 14",
          "cat-cel",
          [],
          [
            new ProductVariant("p-1", "IPH14-NEGRO", [
              ProductClassificationValue.fromOption("c-color", "o-negro"),
            ]),
            new ProductVariant("v-2", "IPH14-BLANCO", [
              ProductClassificationValue.fromOption("c-color", "o-blanco"),
            ]),
          ],
        ),
      );

      const product = commands.refreshVariants("p-1");

      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1",
        "v-2",
        "p-1:o-verde",
      ]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-NEGRO",
        "IPH14-BLANCO",
        "IPH14-VERDE",
      ]);
    });

    it("no toca el producto cuando no hay combinaciones nuevas", () => {
      const { commands, productRepository } = crearAplicacionesConVariantes();
      const creado = crearProductoConVariantes(commands);

      expect(commands.refreshVariants("p-1")).toBe(creado);
      expect(productRepository.findById("p-1")).toBe(creado);
    });

    it("no agrega nada cuando la categoría no declara clasificaciones que varíen", () => {
      const { commands } = crearAplicaciones();
      const creado = commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
      });

      expect(commands.refreshVariants("p-1")).toBe(creado);
    });

    it("falla con código PRODUCT_NOT_FOUND cuando el producto no existe", () => {
      const { commands } = crearAplicacionesConVariantes();
      const refrescar = () => commands.refreshVariants("p-9");

      expect(refrescar).toThrow(ProductNotFoundError);
      expect(refrescar).toThrow(
        expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
      );
    });

    it("rechaza el alta de una variante cuyo sku ya usa otro producto", () => {
      const { commands, classifications, categories, productRepository } =
        crearAplicacionesConVariantes();
      const creado = crearProductoConVariantes(commands);
      classifications.update("c-color", { options: coloresConVerde });
      categories.create({ id: "cat-simple", name: "Simples" });
      commands.create({
        id: "p-2",
        name: "Otro",
        categoryId: "cat-simple",
        sku: "IPH14-VERDE-128",
      });

      const refrescar = () => commands.refreshVariants("p-1");

      expect(refrescar).toThrow(SkuInUseError);
      expect(refrescar).toThrow(
        expect.objectContaining({
          code: "SKU_IN_USE",
          sku: "IPH14-VERDE-128",
          productId: "p-2",
        }),
      );
      expect(productRepository.findById("p-1")).toBe(creado);
      expect(productRepository.findById("p-1")?.variants).toHaveLength(4);
    });

    it("rechaza guardar cuando el producto guardado cambió", () => {
      const {
        commands,
        classifications,
        categoryRepository,
        classificationRepository,
        productRepository,
      } = crearAplicacionesConVariantes();
      const creado = crearProductoConVariantes(commands);
      classifications.update("c-color", { options: coloresConVerde });
      const actual = new Product(
        creado.id,
        "iPhone 15",
        creado.categoryId,
        creado.values,
        creado.variants,
        creado.createdAt,
        creado.updatedAt,
      );
      productRepository.save(actual);
      const conLecturaVieja = new ProductCommands(
        categoryRepository,
        classificationRepository,
        new RepositorioConLecturaVieja(productRepository, creado),
      );

      const refrescar = () => conLecturaVieja.refreshVariants("p-1");

      expect(refrescar).toThrow(ConcurrentProductModificationError);
      expect(refrescar).toThrow(
        expect.objectContaining({ code: "PRODUCT_CONCURRENT_MODIFICATION" }),
      );
      expect(productRepository.findById("p-1")).toBe(actual);
      expect(productRepository.findById("p-1")?.variants).toHaveLength(4);
    });

    /** Cuenta las lecturas de skus que pide el refresco. */
    class RepositorioQueCuenta extends InMemoryProductRepository {
      lecturas = 0;

      override findOwnersOfSkus(skus: readonly string[]): readonly Product[] {
        this.lecturas += 1;

        return super.findOwnersOfSkus(skus);
      }
    }

    /** Cuenta las lecturas de clasificaciones que pide el refresco. */
    class ClasificacionesQueCuentan extends InMemoryClassificationRepository {
      lecturas = 0;

      override findById(id: string): Classification | null {
        this.lecturas += 1;

        return super.findById(id);
      }
    }

    it("resuelve los skus nuevos en una sola lectura", () => {
      const productRepository = new RepositorioQueCuenta();
      const { commands, classifications } = crearAplicacionesConVariantes({
        productRepository,
      });
      crearProductoConVariantes(commands);
      classifications.update("c-color", { options: coloresConVerde });
      const antes = productRepository.lecturas;

      commands.refreshVariants("p-1");

      expect(productRepository.lecturas - antes).toBe(1);
    });

    it("resuelve cada clasificación una sola vez", () => {
      const classificationRepository = new ClasificacionesQueCuentan();
      const { commands, classifications } = crearAplicacionesConVariantes({
        classificationFieldIds: ["c-color", "c-memoria"],
        classificationRepository,
      });
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
      });
      classifications.update("c-color", { options: coloresConVerde });
      const antes = classificationRepository.lecturas;

      commands.refreshVariants("p-1");

      expect(classificationRepository.lecturas - antes).toBe(2);
    });
  });

  describe("sku compuesto por la política", () => {
    /** Aplicación armada con la política que recibe; la categoría declara un eje de dos opciones. */
    const crearAplicacionesConPolitica = (skuPolicy: SkuPolicy) => {
      const classificationRepository = new InMemoryClassificationRepository();
      const categoryRepository = new InMemoryCategoryRepository();
      const productRepository = new InMemoryProductRepository();
      const categories = new CategoryApplication(
        categoryRepository,
        classificationRepository,
        productRepository,
      );
      const classifications = new ClassificationApplication(
        classificationRepository,
        categoryRepository,
        productRepository,
      );

      classifications.create({
        id: "c-color",
        name: "Color",
        options: [
          { id: "o-negro", name: "Negro" },
          { id: "o-azul", name: "Azul" },
        ],
      });
      categories.create({
        id: "cat-1",
        name: "Carnes",
        classificationFieldIds: ["c-color"],
      });

      return {
        commands: new ProductCommands(
          categoryRepository,
          classificationRepository,
          productRepository,
          skuPolicy,
        ),
        queries: new ProductQueries(
          categoryRepository,
          classificationRepository,
          productRepository,
        ),
        productRepository,
      };
    };

    it("compone el sku de la variante base cuando el llamador no lo informa", () => {
      const { commands, productRepository } = crearAplicaciones();
      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-1",
      });
      const [base] = product.variants;

      expect(base?.id).toBe("p-1");
      expect(base?.sku).toBe("BRR-IPHONE-14");
      expect(productRepository.findById("p-1")).toBe(product);
    });

    it("compone BRR-SKU cuando el nombre no tiene nada alfanumérico", () => {
      const { commands } = crearAplicaciones();
      const product = commands.create({
        id: "p-1",
        name: "¡!!",
        categoryId: "cat-1",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "BRR-SKU",
      ]);
    });

    it("suma el número de intento cuando el nombre ya tiene sku", () => {
      const { commands, productRepository } = crearAplicaciones();
      const crear = (id: string) =>
        commands.create({ id, name: "iPhone 14", categoryId: "cat-1" });

      const primera = crear("p-1");
      const segunda = crear("p-2");
      const tercera = crear("p-3");

      expect(primera.variants.map((variant) => variant.sku)).toEqual([
        "BRR-IPHONE-14",
      ]);
      expect(segunda.variants.map((variant) => variant.sku)).toEqual([
        "BRR-IPHONE-14-2",
      ]);
      expect(tercera.variants.map((variant) => variant.sku)).toEqual([
        "BRR-IPHONE-14-3",
      ]);
      expect(productRepository.findAll()).toHaveLength(3);
    });

    it("usa la política inyectada en lugar de la predeterminada", () => {
      const { commands, queries } = crearAplicacionesConPolitica(
        () => "000001",
      );
      const product = commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "000001",
      ]);
      expect(queries.find("p-1")).toBe(product);
    });

    it("informa el número de intento cuando el sku ya existe", () => {
      const intentos: number[] = [];
      const { commands } = crearAplicacionesConPolitica(({ attempt }) => {
        intentos.push(attempt);

        return attempt === 0 ? "BRR-ASADO" : "BRR-ASADO-2";
      });

      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "BRR-ASADO",
      });
      const product = commands.create({
        id: "p-2",
        name: "Asado",
        categoryId: "cat-1",
      });

      expect(intentos).toEqual([0, 1]);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "BRR-ASADO-2",
      ]);
    });

    it("nunca llama a la política cuando el sku es explícito", () => {
      const { commands, queries } = crearAplicacionesConPolitica(() => {
        throw new Error("la política no debe llamarse");
      });
      const product = commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "CAR-ASADO-01",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "CAR-ASADO-01",
      ]);
      expect(queries.find("p-1")).toBe(product);
    });

    it("rechaza el sku en blanco que devuelve la política sin guardar el producto", () => {
      const { commands, queries, productRepository } =
        crearAplicacionesConPolitica(() => "  ");
      const crear = () =>
        commands.create({ id: "p-1", name: "Asado", categoryId: "cat-1" });

      expect(crear).toThrow(InvalidProductVariantError);
      expect(crear).toThrow("el sku no puede estar vacío");
      expect(queries.find("p-1")).toBeNull();
      expect(productRepository.findAll()).toHaveLength(0);
    });

    it("agota los intentos cuando la política repite un sku tomado", () => {
      let llamadas = 0;
      const { commands, queries, productRepository } =
        crearAplicacionesConPolitica(() => {
          llamadas += 1;

          return "ECO";
        });

      commands.create({
        id: "p-1",
        name: "Eco",
        categoryId: "cat-1",
        sku: "ECO",
      });

      const crear = () =>
        commands.create({ id: "p-2", name: "Eco 2", categoryId: "cat-1" });
      let capturado: unknown = null;

      try {
        crear();
      } catch (error) {
        capturado = error;
      }

      expect(capturado).toBeInstanceOf(SkuPolicyExhaustedError);
      expect(capturado).toMatchObject({
        code: "SKU_POLICY_EXHAUSTED",
        attempts: 100,
      });
      expect(llamadas).toBe(100);
      expect(queries.find("p-2")).toBeNull();
      expect(productRepository.findAll()).toHaveLength(1);
    });

    it("compone un sku libre cuando el tomado lo lleva otra variante", () => {
      const { commands } = crearAplicacionesConPolitica(({ attempt }) =>
        attempt === 0 ? "BASE-1-AZUL" : "LIBRE",
      );

      commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "BASE-1",
      });
      commands.updateVariant("p-1", "p-1", { sku: "BASE-1-AZUL" });

      const product = commands.create({
        id: "p-2",
        name: "Milanesa",
        categoryId: "cat-1",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual(["LIBRE"]);
    });

    it("permite reemplazar el sku compuesto con updateVariant", () => {
      const { commands, productRepository } = crearAplicaciones();
      const product = commands.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
      });
      const actualizado = commands.updateVariant("p-1", "p-1", {
        sku: "BRR-ASADO-01",
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "BRR-ASADO",
      ]);
      expect(actualizado.variants.map((variant) => variant.sku)).toEqual([
        "BRR-ASADO-01",
      ]);
      expect(productRepository.findById("p-1")).toBe(actualizado);
    });
  });
});

describe("ProductCommands sin leer el catálogo entero", () => {
  /** Repositorio que estalla si una validación vuelve a pedir todos los productos. */
  class RepositorioSinCatalogo extends InMemoryProductRepository {
    override findAll(): readonly Product[] {
      throw new Error("la validación no debe recorrer el catálogo entero");
    }
  }

  const crearAplicacionesSinCatalogo = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const categoryRepository = new InMemoryCategoryRepository();
    const productRepository = new RepositorioSinCatalogo();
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

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        { id: "o-negro", name: "Negro" },
        { id: "o-azul", name: "Azul" },
      ],
    });
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color"],
    });

    return { commands, productRepository };
  };

  it("crea un producto con sku explícito", () => {
    const { commands } = crearAplicacionesSinCatalogo();

    const product = commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual(["IPH-1"]);
  });

  it("crea un producto con el sku que compone la política", () => {
    const { commands } = crearAplicacionesSinCatalogo();

    const product = commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
    });

    expect(product.variants[0]?.sku).not.toBe("");
  });

  it("sigue rechazando un sku que ya lleva otro producto", () => {
    const { commands } = crearAplicacionesSinCatalogo();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    expect(() =>
      commands.create({
        id: "p-2",
        name: "iPhone 15",
        categoryId: "cat-cel",
        sku: "IPH-1",
      }),
    ).toThrow(SkuInUseError);
  });

  it("actualiza el sku de una variante", () => {
    const { commands } = crearAplicacionesSinCatalogo();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "BRR-IPH",
    });

    const product = commands.updateVariant("p-1", "p-1", {
      sku: "IPH-1",
    });

    expect(product.variants[0]?.sku).toBe("IPH-1");
  });
});

describe("ProductCommands lee los skus una sola vez por escritura", () => {
  /** Cuenta las lecturas de skus que pide cada operación. */
  class RepositorioQueCuenta extends InMemoryProductRepository {
    lecturas = 0;

    override findOwnersOfSkus(skus: readonly string[]): readonly Product[] {
      this.lecturas += 1;

      return super.findOwnersOfSkus(skus);
    }
  }

  const crearAplicacionesQueCuentan = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const categoryRepository = new InMemoryCategoryRepository();
    const productRepository = new RepositorioQueCuenta();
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

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        { id: "o-negro", name: "Negro" },
        { id: "o-azul", name: "Azul" },
      ],
      varies: true,
    });
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color"],
    });

    return { commands, productRepository };
  };

  it("una lectura al crear con sku explícito", () => {
    const { commands, productRepository } = crearAplicacionesQueCuentan();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    expect(productRepository.lecturas).toBe(1);
  });

  it("una lectura al crear con el sku que compone la política", () => {
    const { commands, productRepository } = crearAplicacionesQueCuentan();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
    });

    expect(productRepository.lecturas).toBe(1);
  });

  it("una lectura para todas las variantes del alta", () => {
    const { commands, productRepository } = crearAplicacionesQueCuentan();

    const product = commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH-1-NEGRO",
      "IPH-1-AZUL",
    ]);
    expect(productRepository.lecturas).toBe(1);
  });
});

describe("ProductCommands lee cada clasificación una sola vez al crear", () => {
  /** Cuenta las lecturas de clasificaciones que pide cada alta. */
  class RepositorioQueCuentaClasificaciones extends InMemoryClassificationRepository {
    lecturas = 0;

    override findById(id: string): Classification | null {
      this.lecturas += 1;

      return super.findById(id);
    }
  }

  const crearAplicacionesQueCuentan = () => {
    const classificationRepository = new RepositorioQueCuentaClasificaciones();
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

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        { id: "o-negro", name: "Negro" },
        { id: "o-azul", name: "Azul" },
        { id: "o-gris", name: "Gris" },
      ],
      varies: true,
    });
    classifications.create({
      id: "c-talle",
      name: "Talle",
      options: [
        { id: "o-s", name: "S" },
        { id: "o-m", name: "M" },
        { id: "o-l", name: "L" },
      ],
      varies: true,
    });
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color", "c-talle"],
    });

    return { commands, classificationRepository };
  };

  it("lee las dos clasificaciones una vez para nueve variantes", () => {
    const { commands, classificationRepository } =
      crearAplicacionesQueCuentan();
    const antes = classificationRepository.lecturas;

    const product = commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    expect(product.variants).toHaveLength(9);
    expect(classificationRepository.lecturas - antes).toBe(2);
  });
});

describe("ProductCommands y la fecha de creación", () => {
  it("la actualización conserva la fecha del producto", () => {
    const { commands } = crearAplicaciones();
    const creado = commands.create({
      id: "p-nuevo",
      name: "Asado",
      categoryId: "cat-1",
      sku: "CAR-ASADO",
    });

    const actualizado = commands.update("p-nuevo", { name: "Asado de tira" });

    expect(actualizado.createdAt).toBe(creado.createdAt);
    expect(actualizado.name).toBe("Asado de tira");
  });

  it("la escritura mueve la fecha de modificación", () => {
    const { commands, productRepository } = crearAplicaciones();

    productRepository.save(
      new Product(
        "p-viejo",
        "Asado",
        "cat-1",
        [],
        [new ProductVariant("p-viejo", "CAR-VIEJO")],
        "2024-01-15T10:00:00.000Z",
        "2024-01-15T10:00:00.000Z",
      ),
    );

    const actualizado = commands.update("p-viejo", { name: "Asado de tira" });

    expect(actualizado.createdAt).toBe("2024-01-15T10:00:00.000Z");
    expect(Date.parse(actualizado.updatedAt)).toBeGreaterThan(
      Date.parse("2024-01-15T10:00:00.000Z"),
    );
  });
});
