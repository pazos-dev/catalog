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
  ProductGridAxisEmptyError,
  ProductGridAxisNotUsedError,
  ProductGridNotApplicableError,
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
import { crearAplicaciones, crearProductoConEjes } from "./productFixtures.js";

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

  it("genera el id de la variante cuando el llamador no lo informa", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const product = commands.addVariant("p-1", {
      sku: "IPH14-BLANCO",
      values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
    });
    const nueva = product.variants[2];

    expect(nueva?.id).not.toBe("");
    expect(nueva?.id).not.toBe("p-1");
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("sigue exigiendo los mismos ejes cuando la variante no trae id", () => {
    const { commands } = crearProductoConEjes();

    expect(() => commands.addVariant("p-1", { sku: "IPH14-BLANCO" })).toThrow(
      "todas las variantes deben cubrir los mismos ejes",
    );
  });

  it("rechaza un id de variante vacío en lugar de generarlo", () => {
    const { commands, productRepository } = crearProductoConEjes();
    const agregar = () =>
      commands.addVariant("p-1", {
        id: "",
        sku: "IPH14-BLANCO",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      });

    expect(agregar).toThrow(InvalidProductVariantError);
    expect(agregar).toThrow("el id no puede estar vacío");
    expect(productRepository.findById("p-1")?.variants).toHaveLength(2);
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

  it("rechaza agregar una variante con el sku de otro producto", () => {
    const { commands, productRepository } = crearProductoConEjes();

    commands.create({
      id: "p-2",
      name: "Otro",
      categoryId: "cat-cel",
      sku: "OTRO-SKU",
    });

    const agregar = () =>
      commands.addVariant("p-1", {
        id: "v-3",
        sku: "OTRO-SKU",
        values: [ProductClassificationValue.fromOption("c-color", "o-blanco")],
      });

    expect(agregar).toThrow(SkuInUseError);
    expect(agregar).toThrow(
      expect.objectContaining({ code: "SKU_IN_USE", productId: "p-2" }),
    );
    expect(agregar).toThrow("El sku OTRO-SKU ya lo usa el producto p-2");
    expect(
      productRepository.findById("p-1")?.variants.map((variant) => variant.sku),
    ).toEqual(["IPH14-NEGRO", "IPH14-AZUL"]);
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

  describe("generateVariants", () => {
    /**
     * Producto de una sola variante con dos ejes de opciones; la marca queda como
     * valor descriptivo del producto. La cuota existe pero la categoría no la declara.
     */
    const crearProductoConGrilla = () => {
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
          { id: "o-blanco", name: "Blanco" },
        ],
      });
      classifications.create({
        id: "c-memoria",
        name: "Memoria",
        options: [
          { id: "o-128", name: "128" },
          { id: "o-256", name: "256" },
        ],
      });
      classifications.create({ id: "c-marca", name: "Marca" });
      classifications.create({ id: "c-cuota", name: "Cuota" });
      categories.create({
        id: "cat-cel",
        name: "Celulares",
        classificationFieldIds: ["c-color", "c-memoria", "c-marca"],
      });

      const commands = new ProductCommands(
        categoryRepository,
        classificationRepository,
        productRepository,
      );
      const product = commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-cel",
        sku: "IPH14",
        values: [ProductClassificationValue.fromText("c-marca", "Apple")],
      });

      return {
        commands,
        classifications,
        categories,
        product,
        categoryRepository,
        classificationRepository,
        productRepository,
      };
    };

    it("genera el producto cartesiano de dos ejes", () => {
      const { commands, productRepository } = crearProductoConGrilla();
      const product = commands.generateVariants("p-1", {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
          { classificationId: "c-memoria", optionIds: ["o-128", "o-256"] },
        ],
      });

      expect(product.variants).toHaveLength(4);
      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14-NEGRO-128",
        "IPH14-NEGRO-256",
        "IPH14-BLANCO-128",
        "IPH14-BLANCO-256",
      ]);
      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-1:o-negro+o-128",
        "p-1:o-negro+o-256",
        "p-1:o-blanco+o-128",
        "p-1:o-blanco+o-256",
      ]);
      expect(productRepository.findById("p-1")).toBe(product);
    });

    it("rechaza la grilla cuando un sku compuesto ya es de otro producto", () => {
      const { commands, productRepository } = crearProductoConGrilla();

      commands.create({
        id: "p-2",
        name: "Otro",
        categoryId: "cat-cel",
        sku: "IPH14-NEGRO",
      });

      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [
            { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
          ],
        });

      expect(generar).toThrow(SkuInUseError);
      expect(generar).toThrow(
        expect.objectContaining({
          code: "SKU_IN_USE",
          sku: "IPH14-NEGRO",
          productId: "p-2",
        }),
      );
      expect(generar).toThrow("El sku IPH14-NEGRO ya lo usa el producto p-2");
      expect(
        productRepository
          .findById("p-1")
          ?.variants.map((variant) => variant.sku),
      ).toEqual(["IPH14"]);
    });

    it("genera una variante por opción cuando hay un solo eje", () => {
      const { commands } = crearProductoConGrilla();
      const product = commands.generateVariants("p-1", {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
        ],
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

    it("compone los ids con el que se generó para el producto", () => {
      const { commands } = crearProductoConGrilla();
      const producto = commands.create({
        name: "iPhone 15",
        categoryId: "cat-cel",
        sku: "IPH15",
      });
      const generado = commands.generateVariants(producto.id, {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
        ],
      });

      expect(generado.variants.map((variant) => variant.id)).toEqual([
        `${producto.id}:o-negro`,
        `${producto.id}:o-blanco`,
      ]);
      expect(generado.variants.map((variant) => variant.sku)).toEqual([
        "IPH15-NEGRO",
        "IPH15-BLANCO",
      ]);
    });

    it("compone el sku con el de la variante base y la llave de cada opción", () => {
      const { commands } = crearProductoConGrilla();

      commands.create({
        id: "p-2",
        name: "iPhone 14 Pro",
        categoryId: "cat-cel",
        sku: "IPH14PRO",
      });

      const product = commands.generateVariants("p-2", {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro"] },
          { classificationId: "c-memoria", optionIds: ["o-128"] },
        ],
      });

      expect(product.variants.map((variant) => variant.sku)).toEqual([
        "IPH14PRO-NEGRO-128",
      ]);
      expect(product.variants.map((variant) => variant.id)).toEqual([
        "p-2:o-negro+o-128",
      ]);
    });

    it("conserva los valores del producto y deja solo ejes en las variantes", () => {
      const { commands } = crearProductoConGrilla();
      const product = commands.generateVariants("p-1", {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
          { classificationId: "c-memoria", optionIds: ["o-128"] },
        ],
      });

      expect(describirValores(product.values)).toEqual([
        ["c-marca", null, "Apple"],
      ]);
      expect(
        product.variants.map((variant) => describirValores(variant.values)),
      ).toEqual([
        [
          ["c-color", "o-negro", null],
          ["c-memoria", "o-128", null],
        ],
        [
          ["c-color", "o-blanco", null],
          ["c-memoria", "o-128", null],
        ],
      ]);
    });

    it("rechaza un eje cuya clasificación la categoría no declara", () => {
      const { commands, productRepository } = crearProductoConGrilla();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-cuota", optionIds: ["o-1"] }],
        });

      expect(generar).toThrow(InvalidProductValueError);
      expect(generar).toThrow(
        "la categoría no declara la clasificación c-cuota",
      );
      expect(productRepository.findById("p-1")?.variants).toHaveLength(1);
    });

    it("rechaza un eje con una clasificación inexistente", () => {
      const { commands } = crearProductoConGrilla();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-9", optionIds: ["o-1"] }],
        });

      expect(generar).toThrow(ClassificationNotFoundError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
      );
    });

    it("rechaza una opción que la clasificación no declara", () => {
      const { commands, productRepository } = crearProductoConGrilla();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-color", optionIds: ["o-9"] }],
        });

      expect(generar).toThrow(UnknownClassificationOptionError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "CLASSIFICATION_OPTION_NOT_FOUND" }),
      );
      expect(productRepository.findById("p-1")?.variants).toHaveLength(1);
    });

    it("rechaza un eje sin opciones", () => {
      const { commands, productRepository } = crearProductoConGrilla();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-color", optionIds: [] }],
        });

      expect(generar).toThrow(ProductGridAxisEmptyError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "PRODUCT_GRID_AXIS_EMPTY" }),
      );
      expect(
        productRepository
          .findById("p-1")
          ?.variants.map((variant) => variant.sku),
      ).toEqual(["IPH14"]);
    });

    it("rechaza un producto que ya tiene variantes con ejes", () => {
      const { commands, productRepository } = crearProductoConEjes();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
        });

      expect(generar).toThrow(ProductGridNotApplicableError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "PRODUCT_GRID_NOT_APPLICABLE" }),
      );
      expect(productRepository.findById("p-1")?.variants).toHaveLength(2);
    });

    it("falla con código PRODUCT_NOT_FOUND cuando el producto no existe", () => {
      const { commands } = crearProductoConGrilla();
      const generar = () =>
        commands.generateVariants("p-9", {
          axes: [{ classificationId: "c-color", optionIds: ["o-negro"] }],
        });

      expect(generar).toThrow(ProductNotFoundError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
      );
    });

    it("no guarda nada cuando el sku compuesto se repite", () => {
      const { commands, classifications, categories, productRepository } =
        crearProductoConGrilla();

      // Dos opciones con el mismo nombre dejan la misma llave: el sku se repite.
      classifications.create({
        id: "c-acabado",
        name: "Acabado",
        options: [
          { id: "o-a", name: "Negro" },
          { id: "o-b", name: "NEGRO" },
        ],
      });
      categories.update("cat-cel", {
        classificationFieldIds: [
          "c-color",
          "c-memoria",
          "c-marca",
          "c-acabado",
        ],
      });

      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [{ classificationId: "c-acabado", optionIds: ["o-a", "o-b"] }],
        });

      expect(generar).toThrow(InvalidProductVariantError);
      expect(generar).toThrow("el sku IPH14-NEGRO está repetido");

      const stored = productRepository.findById("p-1");

      expect(stored?.variants.map((variant) => variant.id)).toEqual(["p-1"]);
      expect(stored?.variants.map((variant) => variant.sku)).toEqual(["IPH14"]);
    });

    /** Grilla leída antes de que otra escritura reemplazara el producto guardado. */
    const crearGrillaConLecturaVieja = () => {
      const grid = crearProductoConGrilla();
      const actual = new Product(
        "p-1",
        grid.product.name,
        grid.product.categoryId,
        grid.product.values,
        [new ProductVariant("p-1", "IPH14-NUEVO")],
      );

      grid.productRepository.save(actual);

      return {
        commands: new ProductCommands(
          grid.categoryRepository,
          grid.classificationRepository,
          new RepositorioConLecturaVieja(grid.productRepository, grid.product),
        ),
        productRepository: grid.productRepository,
        actual,
      };
    };

    it("lanza PRODUCT_CONCURRENT_MODIFICATION cuando el producto guardado cambió", () => {
      const { commands, productRepository, actual } =
        crearGrillaConLecturaVieja();
      const generar = () =>
        commands.generateVariants("p-1", {
          axes: [
            { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
          ],
        });

      expect(generar).toThrow(ConcurrentProductModificationError);
      expect(generar).toThrow(
        expect.objectContaining({ code: "PRODUCT_CONCURRENT_MODIFICATION" }),
      );
      expect(productRepository.findById("p-1")).toBe(actual);
      expect(
        productRepository
          .findById("p-1")
          ?.variants.map((variant) => variant.sku),
      ).toEqual(["IPH14-NUEVO"]);
    });

    it("rechaza una grilla sin ejes", () => {
      const { commands, productRepository } = crearProductoConGrilla();

      expect(() => commands.generateVariants("p-1", { axes: [] })).toThrow(
        "La grilla del producto p-1 no declara ningún eje",
      );
      expect(
        productRepository
          .findById("p-1")
          ?.variants.map((variant) => variant.sku),
      ).toEqual(["IPH14"]);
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
      commands.generateVariants("p-1", {
        axes: [
          { classificationId: "c-color", optionIds: ["o-negro", "o-azul"] },
        ],
      });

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

  it("agrega una variante", () => {
    const { commands, productRepository } = crearAplicacionesSinCatalogo();

    productRepository.save(
      new Product(
        "p-1",
        "iPhone 14",
        "cat-cel",
        [],
        [
          new ProductVariant("p-1", "IPH-1", [
            ProductClassificationValue.fromOption("c-color", "o-negro"),
          ]),
        ],
      ),
    );

    const product = commands.addVariant("p-1", {
      id: "v-2",
      sku: "IPH-1-AZUL",
      values: [ProductClassificationValue.fromOption("c-color", "o-azul")],
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH-1",
      "IPH-1-AZUL",
    ]);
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

  it("genera la grilla de variantes", () => {
    const { commands } = crearAplicacionesSinCatalogo();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    const product = commands.generateVariants("p-1", {
      axes: [{ classificationId: "c-color", optionIds: ["o-negro", "o-azul"] }],
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH-1-NEGRO",
      "IPH-1-AZUL",
    ]);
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

  it("una lectura al agregar una variante", () => {
    const { commands, productRepository } = crearAplicacionesQueCuentan();

    productRepository.save(
      new Product(
        "p-1",
        "iPhone 14",
        "cat-cel",
        [],
        [
          new ProductVariant("p-1", "IPH-1", [
            ProductClassificationValue.fromOption("c-color", "o-negro"),
          ]),
        ],
      ),
    );
    const antes = productRepository.lecturas;

    commands.addVariant("p-1", {
      id: "v-2",
      sku: "IPH-1-AZUL",
      values: [ProductClassificationValue.fromOption("c-color", "o-azul")],
    });

    expect(productRepository.lecturas - antes).toBe(1);
  });

  it("una lectura para toda la grilla de variantes", () => {
    const { commands, productRepository } = crearAplicacionesQueCuentan();

    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });
    const antes = productRepository.lecturas;

    commands.generateVariants("p-1", {
      axes: [{ classificationId: "c-color", optionIds: ["o-negro", "o-azul"] }],
    });

    expect(productRepository.lecturas - antes).toBe(1);
  });
});

describe("ProductCommands lee cada clasificación una sola vez en la grilla", () => {
  /** Cuenta las lecturas de clasificaciones que pide cada operación. */
  class RepositorioQueCuentaClasificaciones extends InMemoryClassificationRepository {
    lecturas = 0;

    override findById(id: string): Classification | null {
      this.lecturas += 1;

      return super.findById(id);
    }
  }

  const crearAplicaciones = () => {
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

    for (const [id, name, options] of [
      [
        "c-color",
        "Color",
        [
          { id: "o-negro", name: "Negro" },
          { id: "o-azul", name: "Azul" },
          { id: "o-gris", name: "Gris" },
        ],
      ],
      [
        "c-talle",
        "Talle",
        [
          { id: "o-s", name: "S" },
          { id: "o-m", name: "M" },
          { id: "o-l", name: "L" },
        ],
      ],
    ] as const) {
      classifications.create({ id, name, options: [...options] });
    }
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color", "c-talle"],
    });
    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: "cat-cel",
      sku: "IPH-1",
    });

    return { commands, classificationRepository };
  };

  it("lee las dos clasificaciones una vez para una grilla de nueve variantes", () => {
    const { commands, classificationRepository } = crearAplicaciones();
    const antes = classificationRepository.lecturas;

    const product = commands.generateVariants("p-1", {
      axes: [
        {
          classificationId: "c-color",
          optionIds: ["o-negro", "o-azul", "o-gris"],
        },
        { classificationId: "c-talle", optionIds: ["o-s", "o-m", "o-l"] },
      ],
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

/**
 * Grilla de dos ejes ya generada: color (dos de sus tres opciones) por memoria
 * (dos de sus tres opciones). La marca queda como valor del producto.
 */
const crearGrilla = (
  productRepository: InMemoryProductRepository = new InMemoryProductRepository(),
  classificationRepository: InMemoryClassificationRepository = new InMemoryClassificationRepository(),
) => {
  const categoryRepository = new InMemoryCategoryRepository();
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
      { id: "o-blanco", name: "Blanco" },
      { id: "o-verde", name: "Verde" },
    ],
  });
  classifications.create({
    id: "c-memoria",
    name: "Memoria",
    options: [
      { id: "o-128", name: "128" },
      { id: "o-256", name: "256" },
      { id: "o-512", name: "512" },
    ],
  });
  classifications.create({ id: "c-marca", name: "Marca" });
  categories.create({
    id: "cat-cel",
    name: "Celulares",
    classificationFieldIds: ["c-color", "c-memoria", "c-marca"],
  });

  const commands = new ProductCommands(
    categoryRepository,
    classificationRepository,
    productRepository,
  );

  commands.create({
    id: "p-1",
    name: "iPhone 14",
    categoryId: "cat-cel",
    sku: "IPH14",
    values: [ProductClassificationValue.fromText("c-marca", "Apple")],
  });

  commands.generateVariants("p-1", {
    axes: [
      { classificationId: "c-color", optionIds: ["o-negro", "o-blanco"] },
      { classificationId: "c-memoria", optionIds: ["o-128", "o-256"] },
    ],
  });

  return { commands, productRepository, classificationRepository };
};

describe("ProductCommands.expandGrid", () => {
  it("agrega sólo las combinaciones que faltan cuando el eje suma una opción", () => {
    const { commands, productRepository } = crearGrilla();

    const product = commands.expandGrid("p-1", {
      classificationId: "c-color",
      optionIds: ["o-verde"],
    });

    expect(product.variants.map((variant) => variant.sku)).toEqual([
      "IPH14-NEGRO-128",
      "IPH14-NEGRO-256",
      "IPH14-BLANCO-128",
      "IPH14-BLANCO-256",
      "IPH14-VERDE-128",
      "IPH14-VERDE-256",
    ]);
    expect(product.variants.map((variant) => variant.id)).toEqual([
      "p-1:o-negro+o-128",
      "p-1:o-negro+o-256",
      "p-1:o-blanco+o-128",
      "p-1:o-blanco+o-256",
      "p-1:o-verde+o-128",
      "p-1:o-verde+o-256",
    ]);
    expect(productRepository.findById("p-1")).toBe(product);
  });

  it("agrega las combinaciones nuevas de memoria y conserva los demás ejes", () => {
    const { commands } = crearGrilla();

    const product = commands.expandGrid("p-1", {
      classificationId: "c-memoria",
      optionIds: ["o-512"],
    });
    const agregada = product.variants.find(
      (variant) => variant.sku === "IPH14-BLANCO-512",
    );

    expect(product.variants).toHaveLength(6);
    expect(
      agregada?.values.map((value) => [value.classificationId, value.optionId]),
    ).toEqual([
      ["c-color", "o-blanco"],
      ["c-memoria", "o-512"],
    ]);
    expect(product.variants.map((variant) => variant.sku).slice(0, 4)).toEqual([
      "IPH14-NEGRO-128",
      "IPH14-NEGRO-256",
      "IPH14-BLANCO-128",
      "IPH14-BLANCO-256",
    ]);
  });

  it("no toca el producto cuando las opciones ya están en la grilla", () => {
    const { commands, productRepository } = crearGrilla();
    const original = productRepository.findById("p-1");

    const product = commands.expandGrid("p-1", {
      classificationId: "c-color",
      optionIds: ["o-negro", "o-blanco"],
    });

    expect(product).toBe(original);
    expect(productRepository.findById("p-1")).toBe(original);
  });

  it("rechaza un eje que el producto no usa", () => {
    const { commands, productRepository } = crearGrilla();
    const original = productRepository.findById("p-1");

    const expandir = () =>
      commands.expandGrid("p-1", {
        classificationId: "c-marca",
        optionIds: ["o-apple"],
      });

    expect(expandir).toThrow(ProductGridAxisNotUsedError);
    expect(expandir).toThrow(
      expect.objectContaining({
        code: "PRODUCT_GRID_AXIS_NOT_USED",
        productId: "p-1",
        classificationId: "c-marca",
      }),
    );
    expect(productRepository.findById("p-1")).toBe(original);
  });

  it("falla con código PRODUCT_NOT_FOUND cuando el producto no existe", () => {
    const { commands } = crearGrilla();
    const expandir = () =>
      commands.expandGrid("p-9", {
        classificationId: "c-color",
        optionIds: ["o-verde"],
      });

    expect(expandir).toThrow(ProductNotFoundError);
    expect(expandir).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("rechaza una opción que la clasificación no declara", () => {
    const { commands } = crearGrilla();

    expect(() =>
      commands.expandGrid("p-1", {
        classificationId: "c-color",
        optionIds: ["o-rosa"],
      }),
    ).toThrow(UnknownClassificationOptionError);
  });
});

describe("ProductCommands.expandGrid lee una sola vez", () => {
  /** Cuenta las lecturas de skus que pide cada operación. */
  class RepositorioQueCuenta extends InMemoryProductRepository {
    lecturas = 0;

    override findOwnersOfSkus(skus: readonly string[]): readonly Product[] {
      this.lecturas += 1;

      return super.findOwnersOfSkus(skus);
    }
  }

  /** Cuenta las lecturas de clasificaciones que pide cada operación. */
  class ClasificacionesQueCuentan extends InMemoryClassificationRepository {
    lecturas = 0;

    override findById(id: string): Classification | null {
      this.lecturas += 1;

      return super.findById(id);
    }
  }

  it("resuelve los skus nuevos en una sola lectura", () => {
    const productRepository = new RepositorioQueCuenta();
    const { commands } = crearGrilla(
      productRepository,
      new ClasificacionesQueCuentan(),
    );
    const antes = productRepository.lecturas;

    commands.expandGrid("p-1", {
      classificationId: "c-color",
      optionIds: ["o-verde"],
    });

    expect(productRepository.lecturas - antes).toBe(1);
  });

  it("resuelve cada clasificación de la grilla una sola vez", () => {
    const classificationRepository = new ClasificacionesQueCuentan();
    const { commands } = crearGrilla(
      new InMemoryProductRepository(),
      classificationRepository,
    );
    const antes = classificationRepository.lecturas;

    commands.expandGrid("p-1", {
      classificationId: "c-color",
      optionIds: ["o-verde"],
    });

    expect(classificationRepository.lecturas - antes).toBe(2);
  });
});
