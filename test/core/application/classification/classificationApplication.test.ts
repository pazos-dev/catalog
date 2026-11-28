import { describe, expect, it } from "vitest";

import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import {
  ClassificationInUseError,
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
