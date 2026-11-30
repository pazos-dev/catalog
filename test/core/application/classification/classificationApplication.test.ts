import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import {
  ClassificationInUseError,
  ClassificationNotFoundError,
  ClassificationQueryWindowError,
  ClassificationRenameRefusedError,
  ConcurrentClassificationModificationError,
} from "../../../../src/core/application/classification/classificationErrors.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import Classification from "../../../../src/core/domain/classification/classification.js";
import { InvalidClassificationError } from "../../../../src/core/domain/classification/classificationErrors.js";
import ClassificationRepository from "../../../../src/core/domain/classification/classificationRepository.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

const crearAplicaciones = () => {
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
  const commands = new ProductCommands(
    categoryRepository,
    classificationRepository,
    productRepository,
  );

  return {
    classifications,
    categories,
    commands,
    categoryRepository,
    classificationRepository,
    productRepository,
  };
};

/** Repositorio con una lectura atrasada: otra escritura ya reemplazó la clasificación. */
class RepositorioConLecturaVieja extends ClassificationRepository {
  constructor(
    private readonly _repository: InMemoryClassificationRepository,
    private readonly _vieja: Classification,
  ) {
    super();
  }

  override findById(id: string): Classification | null {
    return id === this._vieja.id ? this._vieja : this._repository.findById(id);
  }

  override findAll(): readonly Classification[] {
    return this._repository.findAll();
  }

  override save(classification: Classification): void {
    this._repository.save(classification);
  }

  override saveIfUnchanged(
    previous: Classification,
    next: Classification,
  ): boolean {
    return this._repository.saveIfUnchanged(previous, next);
  }

  override removeIfUnchanged(previous: Classification): boolean {
    return this._repository.removeIfUnchanged(previous);
  }
}

/** Aplicación cuya lectura devuelve una clasificación que otra escritura ya reemplazó. */
const crearAppConLecturaVieja = () => {
  const { categoryRepository, classificationRepository, productRepository } =
    crearAplicaciones();
  const vieja = new Classification("c1", "Marca");
  const actual = new Classification("c1", "Fabricante");
  classificationRepository.save(actual);

  return {
    classifications: new ClassificationApplication(
      new RepositorioConLecturaVieja(classificationRepository, vieja),
      categoryRepository,
      productRepository,
    ),
    classificationRepository,
    actual,
  };
};

/** Categoría que declara la clasificación c1, con las opciones ya cargadas. */
const crearCategoriaQueDeclara = () => {
  const aplicaciones = crearAplicaciones();
  const guardada = aplicaciones.classifications.create({
    id: "c1",
    name: "Marca",
    options: [
      { id: "o1", name: "La Superiora" },
      { id: "o2", name: "Otra" },
    ],
  });
  aplicaciones.categories.create({
    id: "cat-1",
    name: "Carnes",
    classificationFieldIds: ["c1"],
  });

  return { ...aplicaciones, guardada };
};

describe("ClassificationApplication", () => {
  it("crea la clasificación y la deja guardada", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
      new InMemoryCategoryRepository(),
      new InMemoryProductRepository(),
    );
    const classification = classifications.create({ id: "c1", name: "Marca" });

    expect(classifications.find("c1")).toBe(classification);
  });

  it("genera el id cuando el llamador no lo informa y guarda la clasificación con ese id", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const classification = classifications.create({ name: "Marca" });

    expect(classification.id).not.toBe("");
    expect(classifications.find(classification.id)).toBe(classification);
    expect(classificationRepository.findById(classification.id)).toBe(
      classification,
    );
  });

  it("genera un id para la opción que el llamador no lo informa", () => {
    const { classifications } = crearAplicaciones();
    const classification = classifications.create({
      name: "Marca",
      options: [{ name: "La Superiora" }],
    });
    const [opcion] = classification.options;

    expect(opcion?.id).not.toBe("");
    expect(classifications.find(classification.id)?.options[0]?.id).toBe(
      opcion?.id,
    );
  });

  it("respeta el id de la opción informado por el llamador", () => {
    const { classifications } = crearAplicaciones();
    const classification = classifications.create({
      id: "c1",
      name: "Marca",
      options: [{ id: "o1", name: "La Superiora" }],
    });

    expect(classification.options.map((option) => option.id)).toEqual(["o1"]);
  });

  it("rechaza un id de clasificación vacío en lugar de generarlo", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const crear = () => classifications.create({ id: "", name: "Marca" });

    expect(crear).toThrow(InvalidClassificationError);
    expect(crear).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_INVALID" }),
    );
    expect(classificationRepository.findAll()).toHaveLength(0);
  });

  it("rechaza un id de opción vacío en lugar de generarlo", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const crear = () =>
      classifications.create({
        id: "c1",
        name: "Marca",
        options: [{ id: "", name: "La Superiora" }],
      });

    expect(crear).toThrow(InvalidClassificationError);
    expect(crear).toThrow("el id de la opción no puede estar vacío");
    expect(classificationRepository.findById("c1")).toBeNull();
  });

  it("crea una clasificación que declara crear variantes", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const classification = classifications.create({
      id: "c1",
      name: "Color",
      options: [{ id: "o1", name: "Negro" }],
      varies: true,
    });

    expect(classification.varies).toBe(true);
    expect(classificationRepository.findById("c1")).toBe(classification);
  });

  it("crea la clasificación sin crear variantes cuando el campo se omite", () => {
    const { classifications } = crearAplicaciones();
    const classification = classifications.create({
      id: "c1",
      name: "Color",
      options: [{ id: "o1", name: "Negro" }],
    });

    expect(classification.varies).toBe(false);
  });

  it("rechaza una clasificación que declara crear variantes sin opciones", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const crear = () =>
      classifications.create({ id: "c1", name: "Color", varies: true });

    expect(crear).toThrow(InvalidClassificationError);
    expect(crear).toThrow(
      "una clasificación que crea variantes necesita al menos una opción",
    );
    expect(classificationRepository.findById("c1")).toBeNull();
  });

  it("actualiza la clasificación para que cree variantes", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    classifications.create({
      id: "c1",
      name: "Color",
      options: [{ id: "o1", name: "Negro" }],
    });

    const classification = classifications.update("c1", { varies: true });

    expect(classification.varies).toBe(true);
    expect(classificationRepository.findById("c1")).toBe(classification);
  });

  it("conserva la marca de variantes cuando el campo se omite", () => {
    const { classifications } = crearAplicaciones();
    classifications.create({
      id: "c1",
      name: "Color",
      options: [{ id: "o1", name: "Negro" }],
      varies: true,
    });

    const classification = classifications.update("c1", { name: "Color" });

    expect(classification.varies).toBe(true);
    expect(classification.options.map((option) => option.id)).toEqual(["o1"]);
  });

  it("rechaza dejar sin opciones una clasificación que declara crear variantes", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    const guardada = classifications.create({
      id: "c1",
      name: "Color",
      options: [{ id: "o1", name: "Negro" }],
      varies: true,
    });

    const quitar = () => classifications.update("c1", { options: [] });

    expect(quitar).toThrow(InvalidClassificationError);
    expect(quitar).toThrow(
      "una clasificación que crea variantes necesita al menos una opción",
    );
    expect(classificationRepository.findById("c1")).toBe(guardada);
  });

  it("requiere una clasificación existente con código estable", () => {
    const classifications = new ClassificationApplication(
      new InMemoryClassificationRepository(),
      new InMemoryCategoryRepository(),
      new InMemoryProductRepository(),
    );

    expect(() => classifications.require("c9")).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_NOT_FOUND" }),
    );
  });

  it("renombra una clasificación que ninguna categoría declara", () => {
    const { classifications, classificationRepository } = crearAplicaciones();
    classifications.create({ id: "c1", name: "Marca" });

    const classification = classifications.update("c1", {
      name: "Fabricante",
    });

    expect(classification.id).toBe("c1");
    expect(classification.name).toBe("Fabricante");
    expect(classificationRepository.findById("c1")).toBe(classification);
  });

  it("conserva las opciones cuando solo cambia el nombre", () => {
    const { classifications } = crearAplicaciones();
    classifications.create({
      id: "c1",
      name: "Marca",
      options: [{ id: "o1", name: "La Superiora" }],
    });

    const classification = classifications.update("c1", {
      name: "Fabricante",
    });

    expect(classification.options.map((option) => option.id)).toEqual(["o1"]);
  });

  it("conserva el nombre cuando solo cambian las opciones", () => {
    const { classifications } = crearAplicaciones();
    classifications.create({ id: "c1", name: "Marca" });

    const classification = classifications.update("c1", {
      options: [{ id: "o1", name: "La Superiora" }],
    });

    expect(classification.name).toBe("Marca");
    expect(classification.options.map((option) => option.name)).toEqual([
      "La Superiora",
    ]);
  });

  it("agrega una opción a la clasificación", () => {
    const { classifications, classificationRepository } =
      crearCategoriaQueDeclara();

    const classification = classifications.update("c1", {
      options: [
        { id: "o1", name: "La Superiora" },
        { id: "o2", name: "Otra" },
        { id: "o3", name: "Nueva" },
      ],
    });

    expect(classification.options).toHaveLength(3);
    expect(classificationRepository.findById("c1")).toBe(classification);
  });

  it("quita una opción que ningún producto usa", () => {
    const { classifications } = crearCategoriaQueDeclara();

    const classification = classifications.update("c1", {
      options: [{ id: "o1", name: "La Superiora" }],
    });

    expect(classification.options.map((option) => option.id)).toEqual(["o1"]);
  });

  it("rechaza renombrar una clasificación que una categoría declara", () => {
    const { classifications, classificationRepository, guardada } =
      crearCategoriaQueDeclara();

    const renombrar = () =>
      classifications.update("c1", { name: "Fabricante" });

    expect(renombrar).toThrow(ClassificationRenameRefusedError);
    expect(renombrar).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_RENAME_REFUSED" }),
    );
    expect(classificationRepository.findById("c1")).toBe(guardada);
    expect(classificationRepository.findById("c1")?.name).toBe("Marca");
  });

  it("acepta el nombre actual de una clasificación que una categoría declara", () => {
    const { classifications } = crearCategoriaQueDeclara();

    expect(() => classifications.update("c1", { name: "Marca" })).not.toThrow();
  });

  it("rechaza quitar una opción que un producto usa", () => {
    const { classifications, commands, classificationRepository } =
      crearCategoriaQueDeclara();
    const guardada = classificationRepository.findById("c1");
    commands.create({
      id: "p-1",
      name: "Asado",
      categoryId: "cat-1",
      sku: "SKU-1",
      values: [ProductClassificationValue.fromOption("c1", "o1")],
    });

    const quitar = () =>
      classifications.update("c1", {
        options: [{ id: "o2", name: "Otra" }],
      });

    expect(quitar).toThrow(ClassificationInUseError);
    expect(quitar).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_IN_USE" }),
    );
    expect(classificationRepository.findById("c1")).toBe(guardada);
  });

  it("rechaza quitar una opción que usa una variante del producto", () => {
    const { classifications, productRepository } = crearCategoriaQueDeclara();
    productRepository.save(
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
    );

    expect(() =>
      classifications.update("c1", {
        options: [{ id: "o1", name: "La Superiora" }],
      }),
    ).toThrow(expect.objectContaining({ code: "CLASSIFICATION_IN_USE" }));
  });

  it("elimina una clasificación que ninguna categoría declara", () => {
    const { classifications } = crearAplicaciones();
    classifications.create({ id: "c1", name: "Marca" });

    classifications.remove("c1");

    expect(classifications.find("c1")).toBeNull();
  });

  it("rechaza eliminar una clasificación que una categoría declara", () => {
    const { classifications, classificationRepository } =
      crearCategoriaQueDeclara();
    const guardada = classificationRepository.findById("c1");

    const eliminar = () => classifications.remove("c1");

    expect(eliminar).toThrow(ClassificationInUseError);
    expect(eliminar).toThrow(
      expect.objectContaining({ code: "CLASSIFICATION_IN_USE" }),
    );
    expect(classificationRepository.findById("c1")).toBe(guardada);
  });

  it("rechaza actualizar una clasificación cuando la guardada cambió", () => {
    const { classifications, classificationRepository, actual } =
      crearAppConLecturaVieja();

    const actualizar = () => classifications.update("c1", { name: "Origen" });

    expect(actualizar).toThrow(ConcurrentClassificationModificationError);
    expect(actualizar).toThrow(
      expect.objectContaining({
        code: "CLASSIFICATION_CONCURRENT_MODIFICATION",
      }),
    );
    expect(classificationRepository.findById("c1")).toBe(actual);
    expect(classificationRepository.findById("c1")?.name).toBe("Fabricante");
  });

  it("rechaza eliminar una clasificación cuando la guardada cambió", () => {
    const { classifications, classificationRepository, actual } =
      crearAppConLecturaVieja();

    const eliminar = () => classifications.remove("c1");

    expect(eliminar).toThrow(ConcurrentClassificationModificationError);
    expect(eliminar).toThrow(
      expect.objectContaining({
        code: "CLASSIFICATION_CONCURRENT_MODIFICATION",
      }),
    );
    expect(classificationRepository.findById("c1")).toBe(actual);
  });
});

/** Aplicaciones vacías, para los listados. */
const crearListado = () => {
  const classificationRepository = new InMemoryClassificationRepository();
  const categoryRepository = new InMemoryCategoryRepository();
  const productRepository = new InMemoryProductRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
    categoryRepository,
    productRepository,
  );

  return { classifications, classificationRepository };
};

describe("ClassificationApplication.search", () => {
  const catalogar = () => {
    const aplicaciones = crearListado();

    for (const [id, name] of [
      ["c-2", "Color"],
      ["c-1", "Ámbar"],
      ["c-3", "Talle"],
      ["c-4", "Corte"],
    ] as const) {
      aplicaciones.classifications.create({ id, name });
    }

    return aplicaciones;
  };

  it("ordena por nombre sin distinguir mayúsculas ni acentos", () => {
    const pagina = catalogar().classifications.search();

    expect(pagina.items.map((item) => item.id)).toEqual([
      "c-1",
      "c-2",
      "c-4",
      "c-3",
    ]);
  });

  it("filtra por el nombre sin distinguir mayúsculas ni acentos", () => {
    const pagina = catalogar().classifications.search({ text: "AMBAR" });

    expect(pagina.items.map((item) => item.id)).toEqual(["c-1"]);
    expect(pagina.total).toBe(1);
  });

  it("lista todo cuando el texto viene en blanco", () => {
    expect(catalogar().classifications.search({ text: "  " }).total).toBe(4);
  });

  it("usa la primera página por defecto", () => {
    const pagina = catalogar().classifications.search();

    expect({ offset: pagina.offset, limit: pagina.limit }).toEqual({
      offset: 0,
      limit: 20,
    });
  });

  it("pagina y cuenta el total del mismo filtro", () => {
    const pagina = catalogar().classifications.search({
      page: { offset: 1, limit: 2 },
    });

    expect(pagina.items.map((item) => item.id)).toEqual(["c-2", "c-4"]);
    expect(pagina.total).toBe(4);
    expect(pagina.offset).toBe(1);
    expect(pagina.limit).toBe(2);
  });

  it("devuelve la página vacía y el total intacto cuando el offset pasa el total", () => {
    const pagina = catalogar().classifications.search({ page: { offset: 9 } });

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(4);
  });

  it("falla con el error de ventana cuando el límite no es válido", () => {
    expect(() =>
      catalogar().classifications.search({ page: { limit: 0 } }),
    ).toThrow(ClassificationQueryWindowError);
  });

  it("falla con el error de ventana cuando el offset es negativo", () => {
    expect(() =>
      catalogar().classifications.search({ page: { offset: -1 } }),
    ).toThrow(ClassificationQueryWindowError);
  });
});

describe("ClassificationApplication.options", () => {
  const catalogar = () => {
    const aplicaciones = crearListado();

    aplicaciones.classifications.create({ id: "c-vacia", name: "Origen" });
    aplicaciones.classifications.create({
      id: "c-talle",
      name: "Talle",
      options: [
        { id: "o-m", name: "M" },
        { id: "o-s", name: "S" },
        { id: "o-l", name: "Largo" },
        { id: "o-xl", name: "Extra largo" },
      ],
    });

    return aplicaciones;
  };

  it("ordena las opciones por nombre", () => {
    const pagina = catalogar().classifications.options("c-talle");

    expect(pagina.items.map((item) => item.id)).toEqual([
      "o-xl",
      "o-l",
      "o-m",
      "o-s",
    ]);
    expect(pagina.total).toBe(4);
  });

  it("filtra las opciones por texto del nombre", () => {
    const pagina = catalogar().classifications.options("c-talle", {
      text: "lar",
    });

    expect(pagina.items.map((item) => item.id)).toEqual(["o-xl", "o-l"]);
  });

  it("pagina las opciones y cuenta el total del filtro", () => {
    const pagina = catalogar().classifications.options("c-talle", {
      page: { offset: 2, limit: 2 },
    });

    expect(pagina.items.map((item) => item.id)).toEqual(["o-m", "o-s"]);
    expect(pagina.total).toBe(4);
  });

  it("devuelve la página vacía cuando la clasificación no declara opciones", () => {
    const pagina = catalogar().classifications.options("c-vacia");

    expect(pagina.items).toEqual([]);
    expect(pagina.total).toBe(0);
  });

  it("falla si la clasificación no existe", () => {
    expect(() => catalogar().classifications.options("c-nada")).toThrow(
      ClassificationNotFoundError,
    );
  });

  it("falla con el error de ventana cuando el límite no es válido", () => {
    expect(() =>
      catalogar().classifications.options("c-talle", { page: { limit: 101 } }),
    ).toThrow(ClassificationQueryWindowError);
  });
});

describe("ClassificationApplication.update sin recorrer el catálogo", () => {
  /** Repositorio que estalla si la actualización vuelve a pedir todos los productos. */
  class RepositorioSinCatalogo extends InMemoryProductRepository {
    override findAll(): readonly Product[] {
      throw new Error("la actualización no debe recorrer el catálogo entero");
    }
  }

  const crearAplicacion = () => {
    const classificationRepository = new InMemoryClassificationRepository();
    const categoryRepository = new InMemoryCategoryRepository();
    const productRepository = new RepositorioSinCatalogo();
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

    return { classifications, productRepository };
  };

  it("quita la opción que ningún producto usa", () => {
    const { classifications } = crearAplicacion();

    const actualizada = classifications.update("c-color", {
      options: [{ id: "o-negro", name: "Negro" }],
    });

    expect(actualizada.options.map((option) => option.id)).toEqual(["o-negro"]);
  });

  it("sigue rechazando quitar una opción que un producto usa", () => {
    const { classifications, productRepository } = crearAplicacion();

    productRepository.save(
      new Product(
        "p-1",
        "iPhone 14",
        "cat-cel",
        [],
        [
          new ProductVariant("p-1", "IPH-1", [
            ProductClassificationValue.fromOption("c-color", "o-azul"),
          ]),
        ],
      ),
    );

    expect(() =>
      classifications.update("c-color", {
        options: [{ id: "o-negro", name: "Negro" }],
      }),
    ).toThrow(ClassificationInUseError);
  });
});
