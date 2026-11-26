import { describe, expect, it } from "vitest";

import Category from "../domain/category/category.js";
import InMemoryCategoryRepository from "../../infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../infrastructure/inMemoryProductRepository.js";
import ClassificationOption from "../domain/classification/classificationOption.js";
import ProductClassificationValue from "../domain/product/productValue.js";
import Product from "../domain/product/product.js";
import ProductVariant from "../domain/product/productVariant.js";
import {
  CategoryNotFoundError,
  UnknownClassificationOptionError,
} from "./applicationErrors.js";
import CategoryApplication from "./categoryApplication.js";
import ClassificationApplication from "./classificationApplication.js";
import ProductApplication from "./productApplication.js";

const crearAplicaciones = () => {
  const classificationRepository = new InMemoryClassificationRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
  );
  const categories = new CategoryApplication(
    new InMemoryCategoryRepository(),
    classificationRepository,
  );
  const products = new ProductApplication(
    categories,
    classifications,
    new InMemoryProductRepository(),
  );

  const marca = classifications.create({
    id: "c1",
    name: "Marca",
    options: [new ClassificationOption("o1", "La Superiora")],
  });
  const corte = classifications.create({ id: "c2", name: "Corte" });
  categories.create({
    id: "cat-1",
    name: "Carnes",
    classificationFieldIds: [marca.id, corte.id],
  });

  return { categories, classifications, products };
};

describe("ProductApplication", () => {
  it("crea el producto y lo deja guardado", () => {
    const { products } = crearAplicaciones();
    const product = products.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(products.find("p-1")).toBe(product);
    expect(product.values).toEqual([]);
  });

  it("acepta una opción declarada por su clasificación", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c1", "o1");

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).not.toThrow();
  });

  it("acepta texto libre", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c2", "Punta de espalda");

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).not.toThrow();
  });

  it("rechaza una categoría inexistente sin guardar el producto", () => {
    const { products } = crearAplicaciones();

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-9",
        sku: "SKU-1",
      }),
    ).toThrow(CategoryNotFoundError);
    expect(products.find("p-1")).toBeNull();
  });

  it("rechaza una clasificación que la categoría no declara", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromText("c9", "algo");

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).toThrow("la categoría no declara la clasificación c9");
    expect(products.find("p-1")).toBeNull();
  });

  it("rechaza una opción que la clasificación no declara", () => {
    const { products } = crearAplicaciones();
    const value = ProductClassificationValue.fromOption("c2", "o9");

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "SKU-1",
        values: [value],
      }),
    ).toThrow(UnknownClassificationOptionError);
    expect(products.find("p-1")).toBeNull();
  });

  it("publica un código estable para la opción desconocida", () => {
    const { products } = crearAplicaciones();

    expect(() =>
      products.create({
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

  it("describe el producto con los atributos por nombre de clasificación", () => {
    const { products } = crearAplicaciones();
    products.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromOption("c1", "o1")],
    });

    expect(products.describe("p-1")).toEqual({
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
    const { products } = crearAplicaciones();
    products.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    expect(products.describe("p-1").attributes).toEqual([
      { classificationId: "c1", classificationName: "Marca", value: null },
      { classificationId: "c2", classificationName: "Corte", value: null },
    ]);
  });

  it("usa el texto libre como valor del atributo", () => {
    const { products } = crearAplicaciones();
    products.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromText("c2", "Punta de espalda")],
    });

    expect(products.describe("p-1").attributes).toEqual([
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
    const classifications = new ClassificationApplication(
      classificationRepository,
    );
    const categories = new CategoryApplication(
      new InMemoryCategoryRepository(),
      classificationRepository,
    );
    const products = new ProductApplication(
      categories,
      classifications,
      new InMemoryProductRepository(),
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
    products.create({
      id: "p-1",
      name: "display Iphon13",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromOption("c1", "o1")],
    });

    expect(products.flatten("p-1")).toEqual({
      id: "p-1",
      name: "display Iphon13",
      category: "pantalla",
      marca: "Apple",
      pesoNeto: null,
    });
  });

  it("aplana el texto libre y quita los acentos de la llave", () => {
    const { products, classifications, categories } = crearAplicaciones();

    classifications.create({ id: "c3", name: "Tamaño" });
    categories.create({
      id: "cat-2",
      name: "pantalla",
      classificationFieldIds: ["c3"],
    });
    products.create({
      id: "p-2",
      name: "display Iphon13",
      categoryId: "cat-2",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromText("c3", "6.1 pulgadas")],
    });

    expect(products.flatten("p-2")).toEqual({
      id: "p-2",
      name: "display Iphon13",
      category: "pantalla",
      tamano: "6.1 pulgadas",
    });
  });

  it("falla con código estable al aplanar un producto inexistente", () => {
    const { products } = crearAplicaciones();

    expect(() => products.flatten("p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("falla con código estable al describir un producto inexistente", () => {
    const { products } = crearAplicaciones();

    expect(() => products.describe("p-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_NOT_FOUND" }),
    );
  });

  it("falla si el repositorio guarda una categoría con una clasificación inexistente", () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
    );
    const products = new ProductApplication(
      new CategoryApplication(categoryRepository, classificationRepository),
      classifications,
      new InMemoryProductRepository(),
    );

    categoryRepository.save(new Category("cat-2", "Bebidas", ["c9"]));
    products.create({
      id: "p-9",
      name: "Agua",
      categoryId: "cat-2",
      sku: "SKU-9",
    });

    expect(() => products.describe("p-9")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });

  /** Producto con eje de color: dos variantes que cubren la misma clasificación. */
  const crearProductoConEjes = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const classifications = new ClassificationApplication(
      classificationRepository,
    );
    const categories = new CategoryApplication(
      new InMemoryCategoryRepository(),
      classificationRepository,
    );
    const productRepository = new InMemoryProductRepository();
    const products = new ProductApplication(
      categories,
      classifications,
      productRepository,
    );

    classifications.create({
      id: "c-color",
      name: "Color",
      options: [
        new ClassificationOption("o-negro", "Negro"),
        new ClassificationOption("o-azul", "Azul"),
      ],
    });
    classifications.create({ id: "c-marca", name: "Marca" });
    categories.create({
      id: "cat-cel",
      name: "Celulares",
      classificationFieldIds: ["c-color", "c-marca"],
    });

    productRepository.save(
      new Product(
        "p-1",
        "iPhone 14",
        "cat-cel",
        [ProductClassificationValue.fromText("c-marca", "Apple")],
        [
          new ProductVariant("p-1", "IPH14-NEGRO", [
            ProductClassificationValue.fromOption("c-color", "o-negro"),
          ]),
          new ProductVariant("v-2", "IPH14-AZUL", [
            ProductClassificationValue.fromOption("c-color", "o-azul"),
          ]),
        ],
      ),
    );

    return { products, productRepository };
  };

  it("crea la variante base con el sku informado", () => {
    const { products } = crearAplicaciones();
    const product = products.create({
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
    const { products } = crearAplicaciones();

    expect(() =>
      products.create({
        id: "p-1",
        name: "Asado",
        categoryId: "cat-1",
        sku: "  ",
      }),
    ).toThrow("el sku no puede estar vacío");
    expect(products.find("p-1")).toBeNull();
  });

  it("describe las variantes con su sku y sus ejes", () => {
    const { products } = crearProductoConEjes();

    expect(products.describe("p-1")).toEqual({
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
    const { products } = crearProductoConEjes();

    expect(products.flattenVariant("p-1", "v-2")).toEqual({
      id: "p-1",
      name: "iPhone 14",
      category: "Celulares",
      sku: "IPH14-AZUL",
      marca: "Apple",
      color: "Azul",
    });
  });

  it("falla con código estable al aplanar una variante inexistente", () => {
    const { products } = crearProductoConEjes();

    expect(() => products.flattenVariant("p-1", "v-9")).toThrow(
      expect.objectContaining({ code: "PRODUCT_VARIANT_NOT_FOUND" }),
    );
  });

  it("falla al describir una variante con una clasificación inexistente", () => {
    const { products, productRepository } = crearProductoConEjes();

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

    expect(() => products.describe("p-2")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });
});

describe("ClassificationApplication", () => {
  it("crea la clasificación y la deja guardada", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
    );
    const classification = classifications.create({ id: "c1", name: "Marca" });

    expect(classifications.find("c1")).toBe(classification);
  });

  it("requiere una clasificación existente con código estable", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
    );

    expect(() => classifications.require("c9")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });
});
