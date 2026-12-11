import { describe, expect, it } from "vitest";

import CategoryCommands, {
  type CreateCategoryInput,
} from "../../../../src/core/application/category/categoryCommands.js";
import ApplicationError from "../../../../src/core/application/shared/applicationError.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import type AttributeRepository from "../../../../src/core/domain/attribute/attributeRepository.js";
import type Category from "../../../../src/core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../../../../src/core/domain/category/categoryQuery.js";
import type CategoryRepository from "../../../../src/core/domain/category/categoryRepository.js";
import { InvalidAttributeError } from "../../../../src/core/domain/attribute/attributeErrors.js";
import { InvalidCategoryError } from "../../../../src/core/domain/category/categoryErrors.js";
import InMemoryAttributeRepository from "../../../../src/infrastructure/inMemoryAttributeRepository.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";

/** Los dos adaptadores reales y los atributos que ya existen en el motor. */
interface Scenario {
  attributes: InMemoryAttributeRepository;
  categories: InMemoryCategoryRepository;
  commands: CategoryCommands;
}

const scenario = async (...attributeNames: string[]): Promise<Scenario> => {
  const attributes = new InMemoryAttributeRepository();
  const categories = new InMemoryCategoryRepository();

  for (const attributeName of attributeNames) {
    await attributes.save(
      new Attribute(`a-${attributeName.toLowerCase()}`, attributeName),
    );
  }

  return {
    attributes,
    categories,
    commands: new CategoryCommands(categories, attributes),
  };
};

/** Id del atributo vivo con ese nombre: los casos hablan de nombres, no de ids. */
const idOf = async (
  attributes: InMemoryAttributeRepository,
  name: string,
): Promise<string> => {
  const found = (await attributes.findAll()).find(
    (attribute) => attribute.name === name,
  );

  if (found === undefined) {
    throw new Error(`no existe el atributo ${name}`);
  }

  return found.id;
};

/** Nombres de los atributos vivos, en orden de alta. */
const namesOf = async (
  attributes: InMemoryAttributeRepository,
): Promise<readonly string[]> =>
  (await attributes.findAll()).map((attribute) => attribute.name);

/** El único atributo vivo: los casos de creación esperan exactamente uno. */
const onlyAttribute = async (
  attributes: InMemoryAttributeRepository,
): Promise<Attribute> => {
  const found = await attributes.findAll();
  const [first] = found;

  if (found.length !== 1 || first === undefined) {
    throw new Error(`se esperaba un único atributo y hay ${found.length}`);
  }

  return first;
};

/** Captura el rechazo: hay reglas que exigen distinguir un código de otro. */
const rejectionOf = async (
  operation: () => Promise<unknown>,
): Promise<Error> => {
  try {
    await operation();
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }

    throw error;
  }

  throw new Error("se esperaba un rechazo");
};

/**
 * Cuenta las lecturas del puerto de atributos y delega en el adaptador real.
 *
 * La optimización es parte del contrato: una sola lectura por comando.
 */
class CountingAttributeRepository implements AttributeRepository {
  private readonly _inner: InMemoryAttributeRepository;
  private _findAllCalls = 0;
  private _findByIdCalls = 0;

  constructor(inner: InMemoryAttributeRepository) {
    this._inner = inner;
  }

  get findAllCalls(): number {
    return this._findAllCalls;
  }

  get findByIdCalls(): number {
    return this._findByIdCalls;
  }

  async findById(id: string): Promise<Attribute | null> {
    this._findByIdCalls += 1;
    return this._inner.findById(id);
  }

  async findAll(): Promise<readonly Attribute[]> {
    this._findAllCalls += 1;
    return this._inner.findAll();
  }

  async save(attribute: Attribute): Promise<void> {
    await this._inner.save(attribute);
  }

  async remove(id: string): Promise<void> {
    await this._inner.remove(id);
  }
}

/**
 * Adaptador real que cuenta las búsquedas por id.
 *
 * Sirve para probar que una entrada inválida no llega al puerto: el caso de uso
 * tiene que rechazarla antes de consultar si el id existe.
 */
class CountingCategoryRepository implements CategoryRepository {
  private readonly _inner: InMemoryCategoryRepository;
  private _findByIdCalls = 0;

  constructor(inner: InMemoryCategoryRepository) {
    this._inner = inner;
  }

  get findByIdCalls(): number {
    return this._findByIdCalls;
  }

  async findById(id: string): Promise<Category | null> {
    this._findByIdCalls += 1;
    return this._inner.findById(id);
  }

  async save(category: Category): Promise<void> {
    await this._inner.save(category);
  }

  async remove(id: string): Promise<void> {
    await this._inner.remove(id);
  }

  async search(filter: CategoryFilter): Promise<CategoryPage> {
    return this._inner.search(filter);
  }
}

/**
 * Adaptador real que responde en un turno posterior.
 *
 * Un repositorio de verdad no contesta en el acto, así que el caso de uso tiene
 * que esperar la respuesta; delegar y diferir la lectura lo deja en evidencia.
 */
class DeferredAttributeRepository implements AttributeRepository {
  private readonly _inner: InMemoryAttributeRepository;

  constructor(inner: InMemoryAttributeRepository) {
    this._inner = inner;
  }

  async findById(id: string): Promise<Attribute | null> {
    await Promise.resolve();
    return this._inner.findById(id);
  }

  async findAll(): Promise<readonly Attribute[]> {
    await Promise.resolve();
    return this._inner.findAll();
  }

  async save(attribute: Attribute): Promise<void> {
    await Promise.resolve();
    await this._inner.save(attribute);
  }

  async remove(id: string): Promise<void> {
    await Promise.resolve();
    await this._inner.remove(id);
  }
}

describe("CategoryCommands", () => {
  it("guarda y devuelve la categoría dada de alta con los nombres resueltos", async () => {
    const { attributes, categories, commands } = await scenario(
      "Marca",
      "Modelo",
    );

    const category = await commands.create({
      id: "cat-1",
      name: "Celulares",
      attributes: ["Marca", "Modelo"],
    });

    expect(category.id).toBe("cat-1");
    expect(category.name).toBe("Celulares");
    expect(category.attributeIds).toEqual([
      await idOf(attributes, "Marca"),
      await idOf(attributes, "Modelo"),
    ]);
    expect(await categories.findById("cat-1")).toBe(category);
  });

  it("da de alta una categoría sin atributos", async () => {
    const { attributes, categories, commands } = await scenario();

    const category = await commands.create({ id: "cat-1", name: "Carnes" });

    expect(category.attributeIds).toEqual([]);
    expect(await namesOf(attributes)).toEqual([]);
    expect(await categories.findById("cat-1")).toBe(category);
  });

  it("genera el id cuando no se lo informan", async () => {
    const { categories, commands } = await scenario();

    const first = await commands.create({ name: "Carnes" });
    const second = await commands.create({ name: "Bebidas" });

    expect(first.id).not.toBe("");
    expect(second.id).not.toBe("");
    expect(first.id).not.toBe(second.id);
    expect(await categories.findById(first.id)).toBe(first);
    expect(await categories.findById(second.id)).toBe(second);
  });

  it("conserva el id que informa el llamador", async () => {
    const { commands } = await scenario();

    const category = await commands.create({ id: "cat-1", name: "Carnes" });

    expect(category.id).toBe("cat-1");
  });

  it("rechaza un id que ya existe sin crear atributos ni categoría", async () => {
    const { attributes, categories, commands } = await scenario("Marca");
    const stored = await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    // "Color" todavía no existe: el id repetido corta antes de crearlo.
    await expect(
      commands.create({
        id: "cat-1",
        name: "Bebidas",
        attributes: ["Color"],
      }),
    ).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_ALREADY_EXISTS" }),
    );

    expect(await categories.findById("cat-1")).toBe(stored);
    expect(stored.name).toBe("Carnes");
    expect(await namesOf(attributes)).toEqual(["Marca"]);
  });

  it("rechaza el nombre en blanco sin crear atributos ni categoría", async () => {
    const { attributes, categories, commands } = await scenario();

    await expect(
      commands.create({ id: "cat-1", name: "   ", attributes: ["Marca"] }),
    ).rejects.toThrow(InvalidCategoryError);

    expect(await categories.findById("cat-1")).toBeNull();
    expect(await namesOf(attributes)).toEqual([]);
  });

  it("rechaza el id en blanco sin crear atributos ni categoría", async () => {
    const { attributes, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({ id: "  ", name: "Carnes", attributes: ["Marca"] }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect(await namesOf(attributes)).toEqual([]);
  });

  it("no guarda ningún atributo cuando un nombre de atributo está en blanco", async () => {
    const { attributes, categories, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "cat-1",
        name: "Carnes",
        attributes: ["Marca", "   "],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidAttributeError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_INVALID" });
    // La categoría no valida: no se escribe el atributo que sí era válido.
    expect(await namesOf(attributes)).toEqual([]);
    expect(await categories.findById("cat-1")).toBeNull();
  });

  it("reutiliza el atributo que ya existe sin mirar mayúsculas ni espacios", async () => {
    const { attributes, commands } = await scenario("Marca");

    const category = await commands.create({
      name: "Celulares",
      attributes: [" MARCA "],
    });

    expect(category.attributeIds).toEqual([await idOf(attributes, "Marca")]);
    expect(await namesOf(attributes)).toEqual(["Marca"]);
  });

  it("crea y guarda el atributo que falta con el nombre recortado", async () => {
    const { attributes, commands } = await scenario();

    const category = await commands.create({
      id: "cat-1",
      name: "Celulares",
      attributes: ["  Modelo  "],
    });

    const created = await onlyAttribute(attributes);
    expect(created.name).toBe("Modelo");
    expect(created.createsVariant).toBe(false);
    expect(category.attributeIds).toEqual([created.id]);
  });

  it("resuelve los nombres en el orden pedido y sin repetir ids", async () => {
    const { attributes, commands } = await scenario("Marca");

    const category = await commands.create({
      id: "cat-1",
      name: "Celulares",
      attributes: ["Modelo", "Marca", "modelo"],
    });

    expect(category.attributeIds).toEqual([
      await idOf(attributes, "Modelo"),
      await idOf(attributes, "Marca"),
    ]);
    expect(await namesOf(attributes)).toEqual(["Marca", "Modelo"]);
  });

  it("resuelve tres atributos con una sola lectura del puerto", async () => {
    const inner = new InMemoryAttributeRepository();
    const counting = new CountingAttributeRepository(inner);
    const commands = new CategoryCommands(
      new InMemoryCategoryRepository(),
      counting,
    );

    await commands.create({
      name: "Celulares",
      attributes: ["Marca", "Modelo", "Color"],
    });

    expect(counting.findAllCalls).toBe(1);
    expect(counting.findByIdCalls).toBe(0);
    expect(await namesOf(inner)).toEqual(["Marca", "Modelo", "Color"]);
  });

  it("espera la respuesta del puerto aunque no llegue en el acto", async () => {
    const inner = new InMemoryAttributeRepository();
    await inner.save(new Attribute("a-marca", "Marca"));
    const commands = new CategoryCommands(
      new InMemoryCategoryRepository(),
      new DeferredAttributeRepository(inner),
    );

    const category = await commands.create({
      id: "cat-1",
      name: "Celulares",
      attributes: [" MARCA "],
    });

    expect(category.attributeIds).toEqual(["a-marca"]);
  });

  it("cambia el nombre", async () => {
    const { attributes, categories, commands } = await scenario("Marca");
    await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const updated = await commands.update("cat-1", { name: "Bebidas" });

    expect(updated.id).toBe("cat-1");
    expect(updated.name).toBe("Bebidas");
    expect(updated.attributeIds).toEqual([await idOf(attributes, "Marca")]);
    expect(await categories.findById("cat-1")).toBe(updated);
  });

  it("cambia los atributos declarados por nombres", async () => {
    const { attributes, categories, commands } = await scenario(
      "Marca",
      "Color",
      "Modelo",
    );
    await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const updated = await commands.update("cat-1", {
      attributes: ["Color", "Modelo"],
    });

    expect(updated.attributeIds).toEqual([
      await idOf(attributes, "Color"),
      await idOf(attributes, "Modelo"),
    ]);
    expect(await categories.findById("cat-1")).toBe(updated);
  });

  it("resuelve los nombres nuevos de la actualización igual que el alta", async () => {
    const { attributes, commands } = await scenario("Marca");
    await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const updated = await commands.update("cat-1", {
      attributes: [" marca ", "Modelo"],
    });

    expect(updated.attributeIds).toEqual([
      await idOf(attributes, "Marca"),
      await idOf(attributes, "Modelo"),
    ]);
    expect(await namesOf(attributes)).toEqual(["Marca", "Modelo"]);
  });

  it("rechaza un nombre nulo en la actualización en vez de conservar el anterior", async () => {
    const { categories, commands } = await scenario("Marca");
    await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    // Un llamador sin tipos puede mandar `null`: omitido es `undefined`, no `null`.
    const rejection = await rejectionOf(() =>
      commands.update("cat-1", { name: null as unknown as string }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect((await categories.findById("cat-1"))?.name).toBe("Carnes");
  });

  it("rechaza un id nulo en el alta en vez de generarlo", async () => {
    const { attributes, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: null as unknown as string,
        name: "Carnes",
        attributes: ["Marca"],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect(await namesOf(attributes)).toEqual([]);
  });

  it("no guarda el atributo nuevo cuando la actualización rechaza el nombre de otro atributo", async () => {
    const { attributes, categories, commands } = await scenario("Marca");
    const stored = await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    // "Color" es nuevo: se resuelve en memoria, pero "   " invalida la escritura.
    const rejection = await rejectionOf(() =>
      commands.update("cat-1", { attributes: ["Color", "   "] }),
    );

    expect(rejection).toBeInstanceOf(InvalidAttributeError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_INVALID" });
    expect(await categories.findById("cat-1")).toBe(stored);
    expect(await namesOf(attributes)).toEqual(["Marca"]);
  });

  it("no guarda los atributos nuevos cuando la actualización rechaza el nombre de la categoría", async () => {
    const { attributes, categories, commands } = await scenario("Marca");
    const stored = await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const rejection = await rejectionOf(() =>
      commands.update("cat-1", { name: "  ", attributes: ["Color", "Talle"] }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect(await categories.findById("cat-1")).toBe(stored);
    expect(await namesOf(attributes)).toEqual(["Marca"]);
  });

  it("rechaza una lista nula de atributos en vez de tomarla como vacía", async () => {
    const { attributes, categories, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "cat-1",
        name: "Carnes",
        attributes: null as unknown as readonly string[],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidAttributeError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_INVALID" });
    expect(await namesOf(attributes)).toEqual([]);
    expect(await categories.findById("cat-1")).toBeNull();
  });

  it("rechaza una entrada inválida sin consultar si el id existe", async () => {
    const categories = new CountingCategoryRepository(
      new InMemoryCategoryRepository(),
    );
    const commands = new CategoryCommands(
      categories,
      new InMemoryAttributeRepository(),
    );

    const rejection = await rejectionOf(() =>
      commands.create({ id: null as unknown as string, name: "Carnes" }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    // El id inválido no llega al puerto: se valida antes de preguntar por él.
    expect(categories.findByIdCalls).toBe(0);
  });

  it("no revela si el id existe cuando la entrada no es válida", async () => {
    const { categories, commands } = await scenario();
    await commands.create({ id: "cat-1", name: "Carnes" });

    // El mismo nombre en blanco, con el id existiendo: el error no lo delata.
    const rejection = await rejectionOf(() =>
      commands.create({ id: "cat-1", name: "   " }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect((await categories.findById("cat-1"))?.name).toBe("Carnes");
  });

  it("no pierde la comprobación de id repetido si el llamador muta la entrada", async () => {
    const inner = new InMemoryAttributeRepository();
    const categories = new InMemoryCategoryRepository();
    const commands = new CategoryCommands(
      categories,
      new DeferredAttributeRepository(inner),
    );
    await commands.create({ id: "cat-1", name: "Carnes" });

    const input: CreateCategoryInput = {
      id: "cat-1",
      name: "Bebidas",
      attributes: ["Marca"],
    };
    const pending = commands.create(input);
    // El llamador muta el objeto mientras el caso de uso espera al puerto.
    delete (input as { id?: string }).id;

    await expect(pending).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_ALREADY_EXISTS" }),
    );
    expect((await categories.findById("cat-1"))?.name).toBe("Carnes");
  });

  it("conserva el campo que no se envía", async () => {
    const { attributes, commands } = await scenario("Marca", "Color");
    await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const soloNombre = await commands.update("cat-1", { name: "Bebidas" });
    expect(soloNombre.attributeIds).toEqual([await idOf(attributes, "Marca")]);

    const soloAtributos = await commands.update("cat-1", {
      attributes: ["Color"],
    });
    expect(soloAtributos.name).toBe("Bebidas");
  });

  it("actualiza el nombre sin resolver los atributos que ya declaraba", async () => {
    const { attributes, commands } = await scenario("Marca");
    const stored = await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });
    await attributes.remove("a-marca");

    const updated = await commands.update("cat-1", { name: "Bebidas" });

    expect(updated.name).toBe("Bebidas");
    expect(updated.attributeIds).toEqual(stored.attributeIds);
  });

  it("rechaza actualizar una categoría que no existe sin crear atributos", async () => {
    const { attributes, categories, commands } = await scenario();

    await expect(
      commands.update("cat-9", { name: "Bebidas", attributes: ["Marca"] }),
    ).rejects.toThrow(expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }));

    expect(await categories.findById("cat-9")).toBeNull();
    expect(await namesOf(attributes)).toEqual([]);
  });

  it("reemplaza la categoría guardada en vez de mutarla", async () => {
    const { categories, commands } = await scenario();
    const stored = await commands.create({ id: "cat-1", name: "Carnes" });

    const updated = await commands.update("cat-1", { name: "Bebidas" });

    expect(updated).not.toBe(stored);
    expect(stored.name).toBe("Carnes");
    expect(await categories.findById("cat-1")).toBe(updated);
  });

  it("deja intacta la categoría guardada cuando el nombre nuevo está en blanco", async () => {
    const { attributes, categories, commands } = await scenario("Marca");
    const stored = await commands.create({
      id: "cat-1",
      name: "Carnes",
      attributes: ["Marca"],
    });

    const rejection = await rejectionOf(() =>
      commands.update("cat-1", { name: "  ", attributes: ["Color"] }),
    );

    expect(rejection).toBeInstanceOf(InvalidCategoryError);
    expect(rejection).toMatchObject({ code: "CATEGORY_INVALID" });
    expect(await categories.findById("cat-1")).toBe(stored);
    expect(stored.name).toBe("Carnes");
    expect(stored.attributeIds).toEqual([await idOf(attributes, "Marca")]);
    expect(await namesOf(attributes)).toEqual(["Marca"]);
  });

  it("elimina la categoría", async () => {
    const { categories, commands } = await scenario();
    await commands.create({ id: "cat-1", name: "Carnes" });

    await commands.remove("cat-1");

    expect(await categories.findById("cat-1")).toBeNull();
  });

  it("rechaza eliminar una categoría que no existe", async () => {
    const { categories, commands } = await scenario();
    const stored = await commands.create({ id: "cat-1", name: "Carnes" });

    await expect(commands.remove("cat-9")).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
    expect(await categories.findById("cat-1")).toBe(stored);
  });

  it("publica códigos de error estables", async () => {
    const { commands } = await scenario();

    await expect(commands.remove("cat-9")).rejects.toThrow(ApplicationError);
    await expect(commands.remove("cat-9")).rejects.toThrow(
      "No existe la categoría cat-9",
    );
    await expect(commands.remove("cat-9")).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );

    const withCategory = await scenario();
    await withCategory.commands.create({ id: "cat-1", name: "Carnes" });

    await expect(
      withCategory.commands.create({ id: "cat-1", name: "Carnes" }),
    ).rejects.toThrow(ApplicationError);
    await expect(
      withCategory.commands.create({ id: "cat-1", name: "Carnes" }),
    ).rejects.toThrow("Ya existe la categoría cat-1");
    await expect(
      withCategory.commands.create({ id: "cat-1", name: "Carnes" }),
    ).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_ALREADY_EXISTS" }),
    );

    await expect(commands.create({ id: "cat-2", name: "   " })).rejects.toThrow(
      expect.objectContaining({ code: "CATEGORY_INVALID" }),
    );
  });
});
