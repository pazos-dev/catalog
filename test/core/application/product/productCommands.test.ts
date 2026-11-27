import { describe, expect, it } from "vitest";

import {
  CategoryNotFoundError,
  ConcurrentProductModificationError,
  ProductNotFoundError,
  UnknownClassificationOptionError,
} from "../../../../src/core/application/shared/applicationErrors.js";
import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import ClassificationOption from "../../../../src/core/domain/classification/classificationOption.js";
import Product from "../../../../src/core/domain/product/product.js";
import {
  InvalidProductValueError,
  InvalidProductVariantError,
} from "../../../../src/core/domain/product/productErrors.js";
import ProductRepository from "../../../../src/core/domain/product/productRepository.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";
import { crearAplicaciones, crearProductoConEjes } from "./productFixtures.js";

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

  it("agrega una variante que cubre los mismos ejes", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.addVariant("p-1", {
      id: "v-3",
      sku: "IPH14-BLANCO",
      values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
    });

    expect(product.variants.map((variant) => variant.id)).toEqual([
      "p-1",
      "v-2",
      "v-3",
    ]);
    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO",
      "IPH14-AZUL",
      "IPH14-BLANCO",
    ]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("rechaza una variante que no cubre los ejes de las demás", () => {
    const { commands } = crearProductoConEjes();

    expect(() =>
      commands.addVariant("p-1", { id: "v-3", sku: "IPH14-BLANCO" }),
    ).toThrow("todas las variantes deben cubrir los mismos ejes");
  });

  it("rechaza una combinación de ejes repetida", () => {
    const { commands } = crearProductoConEjes();
    const agregar = () =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-AZUL-2",
        values: [ProductClassificationValue.fromOption("c-color", "o-azul")],
      });

    expect(agregar).toThrow(InvalidProductVariantError);
    expect(agregar).toThrow(
      "la combinación de ejes de la variante v-3 está repetida",
    );
  });

  it("rechaza un sku repetido al agregar una variante", () => {
    const { commands } = crearProductoConEjes();

    expect(() =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-AZUL",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      }),
    ).toThrow("el sku IPH14-AZUL está repetido");
  });

  it("rechaza un id de variante repetido", () => {
    const { commands } = crearProductoConEjes();

    expect(() =>
      commands.addVariant("p-1", {
        id: "v-2",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      }),
    ).toThrow("la variante v-2 está repetida");
  });

  it("rechaza una clasificación que la categoría no declara en la variante", () => {
    const { commands } = crearProductoConEjes();
    const agregar = () =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromText("c-9", "algo")],
      });

    expect(agregar).toThrow(InvalidProductValueError);
    expect(agregar).toThrow("la categoría no declara la clasificación c-9");
  });

  it("rechaza una opción que la clasificación no declara en la variante", () => {
    const { commands } = crearProductoConEjes();

    expect(() =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-9")],
      }),
    ).toThrow(UnknownClassificationOptionError);
  });

  it("falla con código PRODUCT_NOT_FOUND al agregar una variante a un producto inexistente", () => {
    const { commands } = crearProductoConEjes();
    const agregar = () =>
      commands.addVariant("p-9", {
        id: "v-3",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      });

    expect(agregar).toThrow(ProductNotFoundError);
    expect(agregar).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("deja intacto el producto guardado cuando la variante nueva es inválida", () => {
    const { commands, productRepository } = crearProductoConEjes();

    expect(() =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-AZUL",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      }),
    ).toThrow(InvalidProductVariantError);

    const stored = productRepository.findById("p-1");

    expect(stored?.variants).toHaveLength(2);
    expect(stored?.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO",
      "IPH14-AZUL",
    ]);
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

    override save(product: Product): void {
      this._repository.save(product);
    }

    override saveIfUnchanged(previous: Product, next: Product): boolean {
      return this._repository.saveIfUnchanged(previous, next);
    }
  }

  /** Producto leído antes de que otra escritura guardara una tercera variante. */
  const crearProductoConLecturaVieja = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
    );
    const categoryRepository = new InMemoryCategoryRepository();
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
    );
    const productRepository = new InMemoryProductRepository();

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        new ClassificationOption("o-negro", "Negro"),
        new ClassificationOption("o-azul", "Azul"),
        new ClassificationOption("o-blanco", "Blanco"),
        new ClassificationOption("o-verde", "Verde"),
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

  it("rechaza agregar una variante cuando el producto guardado cambió", () => {
    const { commands } = crearProductoConLecturaVieja();
    const agregar = () =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      });

    expect(agregar).toThrow(ConcurrentProductModificationError);
    expect(agregar).toThrow(
      expect.objectContaining({ code: "PRODUCT_CONCURRENT_MODIFICATION" }),
    );
  });

  it("no sobrescribe el producto que otra escritura guardó", () => {
    const { commands, productRepository, actual } =
      crearProductoConLecturaVieja();

    expect(() =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      }),
    ).toThrow(ConcurrentProductModificationError);

    const stored = productRepository.findById("p-1");

    expect(stored).toBe(actual);
    expect(stored?.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO",
      "IPH14-AZUL",
      "IPH14-VERDE",
    ]);
  });
});
