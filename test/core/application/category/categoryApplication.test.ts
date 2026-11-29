import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import {
  CategoryInUseError,
  CategoryNotFoundError,
  CategoryQueryWindowError,
  ConcurrentCategoryModificationError,
} from "../../../../src/core/application/category/categoryErrors.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import Category from "../../../../src/core/domain/category/category.js";
import { InvalidCategoryError } from "../../../../src/core/domain/category/categoryErrors.js";
import CategoryRepository from "../../../../src/core/domain/category/categoryRepository.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

const crearAplicacion = (
  nombresDeClasificacion: readonly string[] = ["Marca"],
) => {
  const categoryRepository = new InMemoryCategoryRepository();
  const classificationRepository = new InMemoryClassificationRepository();
  const productRepository = new InMemoryProductRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
    categoryRepository,
    productRepository,
  );

  nombresDeClasificacion.forEach((name, index) =>
    classifications.create({ id: `c${index + 1}`, name }),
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

  return {
    categories,
    classifications,
    commands,
    categoryRepository,
    classificationRepository,
    productRepository,
  };
};

/** Repositorio con una lectura atrasada: otra escritura ya reemplazó la categoría. */
class RepositorioConLecturaVieja extends CategoryRepository {
  constructor(
    private readonly _repository: InMemoryCategoryRepository,
    private readonly _vieja: Category,
  ) {
    super();
  }

  override findById(id: string): Category | null {
    return id === this._vieja.id ? this._vieja : this._repository.findById(id);
  }

  override findAll(): readonly Category[] {
    return this._repository.findAll();
  }

  override save(category: Category): void {
    this._repository.save(category);
  }

  override saveIfUnchanged(previous: Category, next: Category): boolean {
    return this._repository.saveIfUnchanged(previous, next);
  }

  override removeIfUnchanged(previous: Category): boolean {
    return this._repository.removeIfUnchanged(previous);
  }
}

/** Aplicación cuya lectura devuelve una categoría que otra escritura ya reemplazó. */
const crearAppConLecturaVieja = () => {
  const { categoryRepository, classificationRepository, productRepository } =
    crearAplicacion();
  const vieja = new Category("cat-1", "Carnes", ["c1"]);
  const actual = new Category("cat-1", "Achuras", ["c1"]);
  categoryRepository.save(actual);

  return {
    categories: new CategoryApplication(
      new RepositorioConLecturaVieja(categoryRepository, vieja),
      classificationRepository,
      productRepository,
    ),
    categoryRepository,
    actual,
  };
};

describe("CategoryApplication", () => {
  it("crea la categoría y la deja guardada", () => {
    const { categories } = crearAplicacion();
    const category = categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    expect(categories.find("cat-1")).toBe(category);
    expect(category.name).toBe("Carnes");
  });

  it("devuelve null al buscar una categoría inexistente", () => {
    expect(crearAplicacion().categories.find("cat-9")).toBeNull();
  });

  it("falla con código estable al requerir una categoría inexistente", () => {
    const { categories } = crearAplicacion();

    expect(() => categories.require("cat-9")).toThrow(CategoryNotFoundError);
    expect(() => categories.require("cat-9")).toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
  });

  it("no guarda nada cuando el dominio rechaza los datos", () => {
    const { categories } = crearAplicacion();

    expect(() => categories.create({ id: "cat-1", name: "  " })).toThrow();
    expect(categories.find("cat-1")).toBeNull();
  });

  it("genera el id cuando el llamador no lo informa y guarda la categoría con ese id", () => {
    const { categories } = crearAplicacion();
    const category = categories.create({ name: "Carnes" });

    expect(category.id).not.toBe("");
    expect(categories.find(category.id)).toBe(category);
  });

  it("genera ids distintos en creaciones consecutivas", () => {
    const { categories } = crearAplicacion();

    const primera = categories.create({ name: "Carnes" });
    const segunda = categories.create({ name: "Achuras" });

    expect(primera.id).not.toBe(segunda.id);
  });

  it("respeta el id informado por el llamador", () => {
    const { categories } = crearAplicacion();
    const category = categories.create({ id: "cat-1", name: "Carnes" });

    expect(category.id).toBe("cat-1");
    expect(categories.find("cat-1")).toBe(category);
  });

  it("rechaza un id vacío en lugar de generarlo", () => {
    const { categories, categoryRepository } = crearAplicacion();
    const crear = () => categories.create({ id: "", name: "Carnes" });

    expect(crear).toThrow(InvalidCategoryError);
    expect(crear).toThrow(
      expect.objectContaining({ code: "CATEGORY_INVALID" }),
    );
    expect(categoryRepository.findAll()).toHaveLength(0);
  });

  it("rechaza una clasificación inexistente sin guardar la categoría", () => {
    const { categories } = crearAplicacion();

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Carnes",
        classificationFieldIds: ["c9"],
      }),
    ).toThrow(expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }));
    expect(categories.find("cat-1")).toBeNull();
  });

  it("rechaza nombres que solo difieren en acentos", () => {
    const { categories } = crearAplicacion(["Tamaño", "Tamano"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
  });

  it.each(["!!!", "Ω", "≡≡", "\uFB01", "\u1AB0"])(
    "rechaza la clasificación %s porque no deja ninguna llave de atributo",
    (name) => {
      const { categories } = crearAplicacion([name]);

      expect(() =>
        categories.create({
          id: "cat-1",
          name: "Celulares",
          classificationFieldIds: ["c1"],
        }),
      ).toThrow(expect.objectContaining({ code: "ATTRIBUTE_KEY_EMPTY" }));
      expect(categories.find("cat-1")).toBeNull();
    },
  );

  it("rechaza una clasificación cuyo nombre choca con un campo fijo", () => {
    const { categories } = crearAplicacion(["Name"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_RESERVED" }),
    );
  });

  it("rechaza la clasificación Sku porque el registro plano ya tiene sku", () => {
    const { categories } = crearAplicacion(["Sku"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1"],
      }),
    ).toThrow("usa la llave reservada sku");
  });

  it("rechaza nombres que solo difieren en mayúsculas y espacios", () => {
    const { categories } = crearAplicacion(["  Marca", "marca  "]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
    expect(categories.find("cat-1")).toBeNull();
  });

  it("acepta nombres distintos aunque compartan una palabra", () => {
    const { categories } = crearAplicacion(["Marca", "Marca del producto"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).not.toThrow();
  });

  it("rechaza dos clasificaciones con el mismo nombre sin guardar la categoría", () => {
    const { categories } = crearAplicacion(["Marca", "Marca"]);

    expect(() =>
      categories.create({
        id: "cat-1",
        name: "Celulares",
        classificationFieldIds: ["c1", "c2"],
      }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
    expect(categories.find("cat-1")).toBeNull();
  });

  it("actualiza el nombre y conserva las clasificaciones declaradas", () => {
    const { categories, categoryRepository } = crearAplicacion();
    categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    const category = categories.update("cat-1", { name: "Achuras" });

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Achuras");
    expect(category.classificationFieldIds).toEqual(["c1"]);
    expect(categoryRepository.findById("cat-1")).toBe(category);
  });

  it("reemplaza las clasificaciones declaradas al actualizar", () => {
    const { categories } = crearAplicacion(["Marca", "Corte"]);
    categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    const category = categories.update("cat-1", {
      classificationFieldIds: ["c2"],
    });

    expect(category.name).toBe("Carnes");
    expect(category.classificationFieldIds).toEqual(["c2"]);
  });

  it("rechaza actualizar con una clasificación inexistente y deja intacta la guardada", () => {
    const { categories, categoryRepository } = crearAplicacion();
    const guardada = categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });

    const actualizar = () =>
      categories.update("cat-1", { classificationFieldIds: ["c9"] });

    expect(actualizar).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
    expect(categoryRepository.findById("cat-1")).toBe(guardada);
    expect(
      categoryRepository.findById("cat-1")?.classificationFieldIds,
    ).toEqual(["c1"]);
  });

  it("vuelve a validar las clasificaciones repetidas al actualizar", () => {
    const { categories, categoryRepository } = crearAplicacion([
      "Marca",
      "Marca",
    ]);
    const guardada = categories.create({ id: "cat-1", name: "Carnes" });

    expect(() =>
      categories.update("cat-1", { classificationFieldIds: ["c1", "c2"] }),
    ).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NAME_REPEATED" }),
    );
    expect(categoryRepository.findById("cat-1")).toBe(guardada);
  });

  it("elimina una categoría que ningún producto usa", () => {
    const { categories } = crearAplicacion();
    categories.create({ id: "cat-1", name: "Carnes" });

    categories.remove("cat-1");

    expect(categories.find("cat-1")).toBeNull();
  });

  it("rechaza eliminar una categoría con productos", () => {
    const { categories, commands, categoryRepository } = crearAplicacion();
    const guardada = categories.create({
      id: "cat-1",
      name: "Carnes",
      classificationFieldIds: ["c1"],
    });
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
    });

    const eliminar = () => categories.remove("cat-1");

    expect(eliminar).toThrow(CategoryInUseError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "CATEGORY_IN_USE" }),
    );
    expect(categoryRepository.findById("cat-1")).toBe(guardada);
  });

  it("rechaza actualizar una categoría cuando la guardada cambió", () => {
    const { categories, categoryRepository, actual } =
      crearAppConLecturaVieja();

    const actualizar = () => categories.update("cat-1", { name: "Cerdo" });

    expect(actualizar).toThrow(ConcurrentCategoryModificationError);
    expect(actualizar).toThrow(
      expect.objectContaining({ code: "CATEGORY_CONCURRENT_MODIFICATION" }),
    );
    expect(categoryRepository.findById("cat-1")).toBe(actual);
    expect(categoryRepository.findById("cat-1")?.name).toBe("Achuras");
  });

  it("rechaza eliminar una categoría cuando la guardada cambió", () => {
    const { categories, categoryRepository, actual } =
      crearAppConLecturaVieja();

    const eliminar = () => categories.remove("cat-1");

    expect(eliminar).toThrow(ConcurrentCategoryModificationError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "CATEGORY_CONCURRENT_MODIFICATION" }),
    );
    expect(categoryRepository.findById("cat-1")).toBe(actual);
  });
});

describe("CategoryApplication.search", () => {
  const catalogar = () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
      new InMemoryProductRepository(),
    );

    for (const [id, name] of [
      ["cat-2", "Bebidas"],
      ["cat-1", "Almacén"],
      ["cat-3", "Carnes"],
    ] as const) {
      categories.create({ id, name });
    }

    return categories;
  };

  it("ordena por nombre sin distinguir mayúsculas ni acentos", () => {
    const pagina = catalogar().search();

    expect(pagina.items.map((item) => item.id)).toEqual([
      "cat-1",
      "cat-2",
      "cat-3",
    ]);
  });

  it("filtra por el nombre sin distinguir acentos", () => {
    const pagina = catalogar().search({ text: "almacen" });

    expect(pagina.items.map((item) => item.id)).toEqual(["cat-1"]);
  });

  it("usa la primera página por defecto y pagina el resto", () => {
    const pagina = catalogar().search({ page: { limit: 2 } });

    expect(pagina.items).toHaveLength(2);
    expect(pagina.total).toBe(3);
    expect({ offset: pagina.offset, limit: pagina.limit }).toEqual({
      offset: 0,
      limit: 2,
    });
  });

  it("devuelve la página vacía y el total intacto cuando el offset pasa el total", () => {
    const pagina = catalogar().search({ page: { offset: 5 } });

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(3);
  });

  it("falla con el error de ventana cuando el límite no es válido", () => {
    expect(() => catalogar().search({ page: { limit: 101 } })).toThrow(
      CategoryQueryWindowError,
    );
  });
});

describe("CategoryApplication.remove sin recorrer el catálogo", () => {
  /** Repositorio que estalla si el borrado vuelve a pedir todos los productos. */
  class RepositorioSinCatalogo extends InMemoryProductRepository {
    override findAll(): readonly Product[] {
      throw new Error("el borrado no debe recorrer el catálogo entero");
    }
  }

  const crearAplicacion = () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new RepositorioSinCatalogo();
    const categories = new CategoryApplication(
      categoryRepository,
      classificationRepository,
      productRepository,
    );

    categories.create({ id: "cat-1", name: "Carnes" });

    return { categories, productRepository };
  };

  it("elimina la categoría que ningún producto usa", () => {
    const { categories } = crearAplicacion();

    expect(() => categories.remove("cat-1")).not.toThrow();
    expect(categories.find("cat-1")).toBeNull();
  });

  it("sigue rechazando la categoría que un producto usa", () => {
    const { categories, productRepository } = crearAplicacion();

    productRepository.save(
      new Product(
        "p-1",
        "Asado",
        "cat-1",
        [],
        [new ProductVariant("p-1", "CAR-ASADO")],
      ),
    );

    expect(() => categories.remove("cat-1")).toThrow(CategoryInUseError);
    expect(categories.find("cat-1")).not.toBeNull();
  });
});
