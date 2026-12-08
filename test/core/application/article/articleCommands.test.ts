import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "../../../../src/core/application/category/categoryErrors.js";
import ArticleCommands, {
  type CreateArticleInput,
} from "../../../../src/core/application/article/articleCommands.js";
import {
  AttributeNotFoundError,
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
} from "../../../../src/core/application/article/articleErrors.js";
import ApplicationError from "../../../../src/core/application/shared/applicationError.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import type AttributeRepository from "../../../../src/core/domain/attribute/attributeRepository.js";
import Category from "../../../../src/core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../../../../src/core/domain/category/categoryQuery.js";
import type CategoryRepository from "../../../../src/core/domain/category/categoryRepository.js";
import type Article from "../../../../src/core/domain/article/article.js";
import {
  InvalidArticleError,
  SkuAlreadyExistsError,
} from "../../../../src/core/domain/article/articleErrors.js";
import type {
  ArticleFilter,
  ArticlePage,
} from "../../../../src/core/domain/article/articleQuery.js";
import type ArticleRepository from "../../../../src/core/domain/article/articleRepository.js";
import InMemoryAttributeRepository from "../../../../src/infrastructure/inMemoryAttributeRepository.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryArticleRepository from "../../../../src/infrastructure/inMemoryArticleRepository.js";

const CELULARES = "cat-cel";
const ROPA = "cat-ropa";

/** Los tres adaptadores reales y el motor ya poblado con atributos y categorías. */
interface Scenario {
  attributes: InMemoryAttributeRepository;
  categories: InMemoryCategoryRepository;
  articles: InMemoryArticleRepository;
  recording: RecordingArticleRepository;
  commands: ArticleCommands;
}

/**
 * Atributos `Marca` (a-marca), `Color` (a-color), `Modelo` (a-modelo) y `Talle`
 * (a-talle, el único que crea variantes).
 *
 * `Celulares` declara marca y color; las demás categorías existen para probar el
 * cambio de categoría, el alta sin valores y el artículo con variantes.
 */
const scenario = async (): Promise<Scenario> => {
  const attributes = new InMemoryAttributeRepository();
  const categories = new InMemoryCategoryRepository();
  const articles = new InMemoryArticleRepository();
  const recording = new RecordingArticleRepository(articles);

  await attributes.save(new Attribute("a-marca", "Marca"));
  await attributes.save(new Attribute("a-color", "Color"));
  await attributes.save(new Attribute("a-modelo", "Modelo"));
  await attributes.save(new Attribute("a-talle", "Talle", true));
  await categories.save(
    new Category(CELULARES, "Celulares", ["a-marca", "a-color"]),
  );
  await categories.save(new Category("cat-vacia", "Vacíos", []));
  await categories.save(
    new Category("cat-tablets", "Tablets", ["a-marca", "a-color"]),
  );
  await categories.save(new Category("cat-simple", "Simples", ["a-marca"]));
  await categories.save(
    new Category("cat-completa", "Completos", [
      "a-marca",
      "a-color",
      "a-modelo",
    ]),
  );
  await categories.save(new Category(ROPA, "Ropa", ["a-marca", "a-talle"]));

  return {
    attributes,
    categories,
    articles,
    recording,
    commands: new ArticleCommands(recording, categories, attributes),
  };
};

/** Los valores completos de un artículo de la categoría `Celulares`. */
const valores = () => [
  { attribute: "Marca", value: "Apple" },
  { attribute: "Color", value: "Negro" },
];

/** Los nombres de los atributos vivos, en orden de alta. */
const namesOf = async (
  attributes: InMemoryAttributeRepository,
): Promise<readonly string[]> =>
  (await attributes.findAll()).map((attribute) => attribute.name);

/** Los valores de un artículo de `Ropa`: la marca queda en el artículo. */
const marcaDeRopa = () => [{ attribute: "Marca", value: "Nike" }];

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
 * Adaptador real que cuenta las escrituras de artículos.
 *
 * Una entrada que no valida no puede llegar al puerto; un id o un sku repetido sí
 * llegan, porque el rechazo lo da el adaptador. `saved` cuenta llamadas a `insert`
 * y a `update`, incluidas las que el adaptador rechaza.
 */
class RecordingArticleRepository implements ArticleRepository {
  private readonly _inner: InMemoryArticleRepository;
  private _saved = 0;

  constructor(inner: InMemoryArticleRepository) {
    this._inner = inner;
  }

  get saved(): number {
    return this._saved;
  }

  async findById(id: string): Promise<Article | null> {
    return this._inner.findById(id);
  }

  async insert(article: Article): Promise<void> {
    this._saved += 1;
    await this._inner.insert(article);
  }

  async update(article: Article): Promise<void> {
    this._saved += 1;
    await this._inner.update(article);
  }

  async remove(id: string): Promise<void> {
    await this._inner.remove(id);
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return this._inner.findByVariantSku(sku);
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    return this._inner.search(filter);
  }
}

/**
 * Adaptador real que contesta la lectura y recién después cede el turno.
 *
 * Modela el repositorio de S22: el `await` entre una lectura y la escritura abre
 * la ventana en la que dos altas del mismo id pasan las dos. La escritura no cede:
 * el chequeo y la escritura del adaptador corren en el mismo tick.
 */
class RacingArticleRepository implements ArticleRepository {
  private readonly _inner: InMemoryArticleRepository;

  constructor(inner: InMemoryArticleRepository) {
    this._inner = inner;
  }

  async findById(id: string): Promise<Article | null> {
    // Lee ahora y cede después: la ventana del bug queda abierta.
    const found = await this._inner.findById(id);
    await Promise.resolve();

    return found;
  }

  async insert(article: Article): Promise<void> {
    await this._inner.insert(article);
  }

  async update(article: Article): Promise<void> {
    await this._inner.update(article);
  }

  async remove(id: string): Promise<void> {
    await this._inner.remove(id);
  }

  async findByVariantSku(sku: string): Promise<Article | null> {
    return this._inner.findByVariantSku(sku);
  }

  async search(filter: ArticleFilter): Promise<ArticlePage> {
    return this._inner.search(filter);
  }
}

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
 * Adaptador real que responde en un turno posterior.
 *
 * Un repositorio de verdad no contesta en el acto, así que el caso de uso tiene
 * que esperar la respuesta; delegar y diferir la lectura lo deja en evidencia.
 */
class DeferredCategoryRepository implements CategoryRepository {
  private readonly _inner: InMemoryCategoryRepository;

  constructor(inner: InMemoryCategoryRepository) {
    this._inner = inner;
  }

  async findById(id: string): Promise<Category | null> {
    await Promise.resolve();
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

describe("ArticleCommands", () => {
  it("rechaza un id de artículo que ya existe sin pisarlo", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "Celular X",
      categoryId: CELULARES,
      values: [
        { attribute: "Marca", value: "Samsung" },
        { attribute: "Color", value: "Negro" },
      ],
    });

    const rejection = await rejectionOf(() =>
      commands.create({ id: "p-1", name: "Otro", categoryId: "cat-vacia" }),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(stored);
    expect(stored.name).toBe("Celular X");
  });

  it("guarda y devuelve el artículo dado de alta con los valores resueltos por nombre", async () => {
    const { articles, commands } = await scenario();

    const article = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      // Llegan al revés que la categoría: el dominio los ordena igual.
      values: [
        { attribute: "Color", value: "Negro" },
        { attribute: "Marca", value: "Apple" },
      ],
    });

    expect(article.id).toBe("p-1");
    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe(CELULARES);
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
    expect(await articles.findById("p-1")).toBe(article);
  });

  it("da de alta un artículo en una categoría que no declara atributos", async () => {
    const { articles, commands } = await scenario();

    const article = await commands.create({
      id: "p-1",
      name: "Genérico",
      categoryId: "cat-vacia",
    });

    expect(article.attributes).toEqual([]);
    expect(article.categoryId).toBe("cat-vacia");
    expect(await articles.findById("p-1")).toBe(article);
  });

  it("genera el id cuando no se lo informan", async () => {
    const { articles, commands } = await scenario();

    const first = await commands.create({
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });
    const second = await commands.create({
      name: "iPhone 15",
      categoryId: CELULARES,
      values: valores(),
    });

    expect(first.id).not.toBe("");
    expect(second.id).not.toBe("");
    expect(first.id).not.toBe(second.id);
    expect(await articles.findById(first.id)).toBe(first);
    expect(await articles.findById(second.id)).toBe(second);
  });

  it("conserva el id que informa el llamador", async () => {
    const { commands } = await scenario();

    const article = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    expect(article.id).toBe("p-1");
  });

  it("rechaza una categoría que no existe sin guardar el artículo", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-9",
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(CategoryNotFoundError);
    expect(rejection).toMatchObject({ code: "CATEGORY_NOT_FOUND" });
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza una categoría nula como inexistente", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: null as unknown as string,
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(CategoryNotFoundError);
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un nombre de atributo que no existe sin crear el atributo ni el artículo", async () => {
    const { attributes, articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [{ attribute: "  Peso ", value: "200 g" }],
      }),
    );

    expect(rejection).toBeInstanceOf(AttributeNotFoundError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_NOT_FOUND" });
    // El nombre viaja recortado: el motor no crea atributos por su cuenta.
    expect(rejection.message).toContain("Peso");
    expect(await namesOf(attributes)).toEqual([
      "Marca",
      "Color",
      "Modelo",
      "Talle",
    ]);
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("deja que el dominio rechace un atributo que la categoría no declara", async () => {
    const { articles, recording, commands } = await scenario();

    // `Modelo` existe, pero no lo declara `Celulares`: la regla es del dominio.
    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [...valores(), { attribute: "Modelo", value: "iPhone 14" }],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("deja que el dominio rechace un atributo declarado sin valor", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [{ attribute: "Marca", value: "Apple" }],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection.message).toContain("falta el valor del atributo a-color");
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("deja que el dominio rechace un atributo repetido en los valores", async () => {
    const { articles, recording, commands } = await scenario();

    // Dos nombres distintos que resuelven al mismo atributo: la regla es del dominio.
    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [
          { attribute: "Marca", value: "Apple" },
          { attribute: " marca ", value: "Samsung" },
          { attribute: "Color", value: "Negro" },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection.message).toContain("está repetido");
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un id nulo en el alta en vez de generarlo", async () => {
    const { articles, recording, commands } = await scenario();

    // Un llamador sin tipos puede mandar `null`: omitido es `undefined`.
    const rejection = await rejectionOf(() =>
      commands.create({
        id: null as unknown as string,
        name: "iPhone 14",
        categoryId: CELULARES,
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    // Ni con un id generado: el nulo no llega a construir el artículo.
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un nombre nulo en el alta", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: null as unknown as string,
        categoryId: CELULARES,
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza una lista de valores nula en vez de tomarla como vacía", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Genérico",
        categoryId: "cat-vacia",
        values: null as unknown as readonly [],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    // La lista nula no se toma como vacía: no se escribe un artículo sin valores.
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un valor que no es texto", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [
          { attribute: "Marca", value: 42 as unknown as string },
          { attribute: "Color", value: "Negro" },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    // El valor que no es texto no llega a recortarse: lo corta la precondición.
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("resuelve los valores con una sola lectura del puerto de atributos", async () => {
    const inner = new InMemoryAttributeRepository();
    await inner.save(new Attribute("a-marca", "Marca"));
    await inner.save(new Attribute("a-color", "Color"));
    const counting = new CountingAttributeRepository(inner);
    const categories = new InMemoryCategoryRepository();
    await categories.save(
      new Category(CELULARES, "Celulares", ["a-marca", "a-color"]),
    );
    const commands = new ArticleCommands(
      new InMemoryArticleRepository(),
      categories,
      counting,
    );

    await commands.create({
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    expect(counting.findAllCalls).toBe(1);
    expect(counting.findByIdCalls).toBe(0);
  });

  it("no lee el puerto de atributos cuando la categoría no existe", async () => {
    const counting = new CountingAttributeRepository(
      new InMemoryAttributeRepository(),
    );
    const commands = new ArticleCommands(
      new InMemoryArticleRepository(),
      new InMemoryCategoryRepository(),
      counting,
    );

    await expect(
      commands.create({
        name: "iPhone 14",
        categoryId: "cat-9",
        values: valores(),
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }));

    expect(counting.findAllCalls).toBe(0);
  });

  it("no lee el puerto de atributos cuando no hay valores", async () => {
    const counting = new CountingAttributeRepository(
      new InMemoryAttributeRepository(),
    );
    const categories = new InMemoryCategoryRepository();
    await categories.save(new Category("cat-vacia", "Vacíos", []));
    const commands = new ArticleCommands(
      new InMemoryArticleRepository(),
      categories,
      counting,
    );

    await commands.create({
      name: "Genérico",
      categoryId: "cat-vacia",
    });

    expect(counting.findAllCalls).toBe(0);
  });

  it("no pierde los datos de la entrada si el llamador la muta", async () => {
    const categories = new InMemoryCategoryRepository();
    await categories.save(
      new Category(CELULARES, "Celulares", ["a-marca", "a-color"]),
    );
    const attributes = new InMemoryAttributeRepository();
    await attributes.save(new Attribute("a-marca", "Marca"));
    await attributes.save(new Attribute("a-color", "Color"));
    const commands = new ArticleCommands(
      new InMemoryArticleRepository(),
      new DeferredCategoryRepository(categories),
      attributes,
    );

    const input: CreateArticleInput = {
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    };
    const pending = commands.create(input);
    // El llamador muta el objeto mientras el caso de uso espera al puerto.
    input.name = "Otro";
    delete (input as { categoryId?: string }).categoryId;

    const article = await pending;

    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe(CELULARES);
  });

  it("cambia el nombre y conserva los valores y la categoría", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const updated = await commands.update("p-1", { name: "iPhone 15" });

    expect(updated.id).toBe("p-1");
    expect(updated.name).toBe("iPhone 15");
    expect(updated.categoryId).toBe(CELULARES);
    expect(updated.attributes).toEqual(stored.attributes);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("rechaza el renombre cuando la categoría sumó un atributo después", async () => {
    const { categories, articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });
    // La categoría crece por detrás: el artículo quedó con la foto anterior y el
    // renombre se revalida contra la categoría actual (decisión del dueño).
    await categories.save(
      new Category(CELULARES, "Celulares", ["a-marca", "a-color", "a-modelo"]),
    );

    const rejection = await rejectionOf(() =>
      commands.update("p-1", { name: "iPhone 15" }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("resuelve las definiciones de la categoría con una sola lectura aunque no traiga valores", async () => {
    const inner = new InMemoryAttributeRepository();
    await inner.save(new Attribute("a-marca", "Marca"));
    await inner.save(new Attribute("a-color", "Color"));
    const counting = new CountingAttributeRepository(inner);
    const categories = new InMemoryCategoryRepository();
    await categories.save(
      new Category(CELULARES, "Celulares", ["a-marca", "a-color"]),
    );
    const articles = new InMemoryArticleRepository();
    const commands = new ArticleCommands(articles, categories, counting);
    await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });
    const readsAfterCreate = counting.findAllCalls;

    const updated = await commands.update("p-1", { name: "iPhone 15" });

    expect(updated.name).toBe("iPhone 15");
    // Los valores ya resueltos se conservan, pero el reparto por variante necesita
    // las definiciones de la categoría: una lectura más, nunca una por atributo.
    expect(counting.findAllCalls).toBe(readsAfterCreate + 1);
    expect(counting.findByIdCalls).toBe(0);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("reemplaza el juego completo de valores", async () => {
    const { articles, commands } = await scenario();
    await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const updated = await commands.update("p-1", {
      values: [
        { attribute: " marca ", value: "Samsung" },
        { attribute: "COLOR", value: "Blanco" },
      ],
    });

    expect(updated.attributes).toEqual([
      { attributeId: "a-marca", value: "Samsung" },
      { attributeId: "a-color", value: "Blanco" },
    ]);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("muda el artículo de categoría cuando la nueva declara los mismos atributos", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const updated = await commands.update("p-1", { categoryId: "cat-tablets" });

    expect(updated.categoryId).toBe("cat-tablets");
    expect(updated.attributes).toEqual(stored.attributes);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("rechaza la mudanza a una categoría que no declara los atributos del artículo", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    // `Simples` solo declara marca: el color del artículo ya no corresponde.
    const rejection = await rejectionOf(() =>
      commands.update("p-1", { categoryId: "cat-simple" }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza la mudanza cuando faltan valores para los atributos que la nueva categoría declara", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    // `Completos` declara además `Modelo`, que la entrada no trae.
    const rejection = await rejectionOf(() =>
      commands.update("p-1", {
        categoryId: "cat-completa",
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection.message).toContain("falta el valor del atributo a-modelo");
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza un nombre de atributo desconocido en la actualización sin tocar el artículo", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const rejection = await rejectionOf(() =>
      commands.update("p-1", {
        values: [{ attribute: "Peso", value: "200 g" }],
      }),
    );

    expect(rejection).toBeInstanceOf(AttributeNotFoundError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_NOT_FOUND" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza un nombre nulo en la actualización en vez de conservar el anterior", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const rejection = await rejectionOf(() =>
      commands.update("p-1", { name: null as unknown as string }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect((await articles.findById("p-1"))?.name).toBe("iPhone 14");
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza actualizar un artículo que no existe sin tocar los atributos", async () => {
    const { attributes, articles, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.update("p-9", {
        values: [{ attribute: "Peso", value: "200 g" }],
      }),
    );

    expect(rejection).toBeInstanceOf(ArticleNotFoundError);
    expect(rejection).toMatchObject({ code: "ARTICLE_NOT_FOUND" });
    expect(await articles.findById("p-9")).toBeNull();
    expect(await namesOf(attributes)).toEqual([
      "Marca",
      "Color",
      "Modelo",
      "Talle",
    ]);
  });

  it("reemplaza el artículo guardado en vez de mutarlo", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const updated = await commands.update("p-1", { name: "iPhone 15" });

    expect(updated).not.toBe(stored);
    expect(stored.name).toBe("iPhone 14");
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("elimina el artículo", async () => {
    const { articles, commands } = await scenario();
    await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    await commands.remove("p-1");

    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza eliminar un artículo que no existe", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

    const rejection = await rejectionOf(() => commands.remove("p-9"));

    expect(rejection).toBeInstanceOf(ArticleNotFoundError);
    expect(rejection).toMatchObject({ code: "ARTICLE_NOT_FOUND" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("publica códigos de error estables", async () => {
    const { commands } = await scenario();

    await expect(commands.remove("p-9")).rejects.toThrow(ApplicationError);
    await expect(commands.remove("p-9")).rejects.toThrow(
      "No existe el artículo p-9",
    );
    await expect(commands.remove("p-9")).rejects.toThrow(
      expect.objectContaining({ code: "ARTICLE_NOT_FOUND" }),
    );

    await expect(
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [{ attribute: "Peso", value: "200 g" }],
      }),
    ).rejects.toThrow(ApplicationError);
    await expect(
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [{ attribute: "Peso", value: "200 g" }],
      }),
    ).rejects.toThrow("No existe el atributo Peso");
    await expect(
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: CELULARES,
        values: [{ attribute: "Peso", value: "200 g" }],
      }),
    ).rejects.toThrow(expect.objectContaining({ code: "ATTRIBUTE_NOT_FOUND" }));
  });
});

describe("ArticleCommands: sku único en el catálogo", () => {
  it("rechaza un sku que ya usa una variante de otro artículo sin pisarlo", async () => {
    const { articles, recording, commands } = await scenario();
    const first = await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });
    const savedAfterFirst = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-2",
        name: "Buzo",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: [
          { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(rejection.message).toContain("SKU-M");
    // El motor ya no pre-chequea: el intento llega al adaptador, que lo rechaza.
    expect(recording.saved).toBe(savedAfterFirst + 1);
    expect(await articles.findById("p-1")).toBe(first);
    expect(await articles.findById("p-2")).toBeNull();
  });

  it("conserva el índice del propio artículo cuando la actualización se rechaza", async () => {
    const { articles, commands } = await scenario();

    await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });
    await commands.create({
      id: "p-2",
      name: "Buzo",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ],
    });

    const rejection = await rejectionOf(() =>
      commands.update("p-2", {
        variants: [
          { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    // El rechazo no puede soltar los skus que el artículo guardado todavía usa.
    expect((await articles.findByVariantSku("SKU-L"))?.id).toBe("p-2");
    expect(
      await rejectionOf(() =>
        commands.create({
          id: "p-3",
          name: "Campera",
          categoryId: ROPA,
          values: marcaDeRopa(),
          variants: [
            { sku: "SKU-L", values: [{ attribute: "Talle", value: "S" }] },
          ],
        }),
      ),
    ).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
  });

  it("no choca con los sku del propio artículo cuando se actualiza", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    // El artículo todavía tiene ese sku mientras se reemplaza el juego: se excluye.
    const updated = await commands.update("p-1", {
      name: "Remera manga corta",
    });

    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-M"]);
    expect(await articles.findById("p-1")).toBe(updated);
    expect(stored.variants[0]!.sku).toBe("SKU-M");
  });

  it("rechaza mover una variante a un sku que ya tiene otro artículo", async () => {
    const { articles, commands } = await scenario();
    await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });
    const stored = await commands.create({
      id: "p-2",
      name: "Buzo",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ],
    });

    const rejection = await rejectionOf(() =>
      commands.update("p-2", {
        variants: [
          { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(await articles.findById("p-2")).toBe(stored);
  });
});

describe("ArticleCommands: unicidad de sku en el adaptador (S21)", () => {
  /** Un alta de la categoría con ejes, con el sku pedido. */
  const altaConSku = (
    id: string,
    name: string,
    sku: string,
  ): CreateArticleInput => ({
    id,
    name,
    categoryId: ROPA,
    values: marcaDeRopa(),
    variants: [{ sku, values: [{ attribute: "Talle", value: "M" }] }],
  });

  it("dos altas concurrentes del mismo sku dejan exactamente un artículo", async () => {
    const { articles, commands } = await scenario();

    const results = await Promise.allSettled([
      commands.create(altaConSku("p-1", "Remera", "SKU-CONC")),
      commands.create(altaConSku("p-2", "Buzo", "SKU-CONC")),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<Article> =>
        result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // La que pierde la carrera la rechaza el adaptador, no el motor.
    const rejection = rejected[0]?.reason as Error;

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(rejection.message).toContain("SKU-CONC");

    const page = await articles.search({ offset: 0, limit: 20 });

    expect(page.catalogTotal).toBe(1);
    expect(page.items[0]).toBe(fulfilled[0]?.value);
    expect(page.items[0]?.variants[0]?.sku).toBe("SKU-CONC");
  });

  it("un alta posterior con el sku ya usado también rechaza", async () => {
    const { articles, commands } = await scenario();
    const first = await commands.create(
      altaConSku("p-1", "Remera", "SKU-TARDE"),
    );

    const rejection = await rejectionOf(() =>
      commands.create(altaConSku("p-2", "Buzo", "SKU-TARDE")),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(first);
    expect(await articles.findById("p-2")).toBeNull();
    expect((await articles.search({ offset: 0, limit: 20 })).catalogTotal).toBe(
      1,
    );
  });

  it("eliminar libera el sku para un alta posterior", async () => {
    const { articles, commands } = await scenario();
    const created = await commands.create(
      altaConSku("p-1", "Remera", "SKU-REUSA"),
    );

    await commands.remove(created.id);

    const again = await commands.create(altaConSku("p-2", "Buzo", "SKU-REUSA"));

    expect(again.variants[0]?.sku).toBe("SKU-REUSA");
    expect(await articles.findById("p-2")).toBe(again);
    expect((await articles.search({ offset: 0, limit: 20 })).catalogTotal).toBe(
      1,
    );
  });
});

describe("ArticleCommands: la colisión de id la rechaza el adaptador (S22)", () => {
  /** El motor con el adaptador de lectura diferida: la ventana del bug, abierta. */
  const racingCommands = async () => {
    const { articles, categories, attributes } = await scenario();

    return {
      articles,
      commands: new ArticleCommands(
        new RacingArticleRepository(articles),
        categories,
        attributes,
      ),
    };
  };

  /** Un alta de la categoría sin atributos: acá solo importa el id. */
  const alta = (name: string): CreateArticleInput => ({
    id: "p-1",
    name,
    categoryId: "cat-vacia",
  });

  it("dos altas concurrentes del mismo id dejan exactamente un artículo", async () => {
    const { articles, commands } = await racingCommands();

    const results = await Promise.allSettled([
      commands.create(alta("Celular X")),
      commands.create(alta("Otro")),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<Article> =>
        result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // La que pierde la carrera la rechaza el adaptador, no el motor.
    const rejection = rejected[0]?.reason as Error;

    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(rejection.message).toContain("p-1");

    const page = await articles.search({ offset: 0, limit: 20 });

    // Lo guardado es el de la ganadora: la segunda no pisa nada.
    expect(page.catalogTotal).toBe(1);
    expect(page.items[0]).toBe(fulfilled[0]?.value);
    expect((await articles.findById("p-1"))?.name).toBe(
      fulfilled[0]?.value.name,
    );
  });
});

describe("ArticleCommands: variante base automática", () => {
  it("arma una sola variante con el nombre del artículo y su sku generado", async () => {
    const { articles, commands } = await scenario();

    const article = await commands.create({
      id: "p-1",
      name: "Genérico",
      categoryId: "cat-vacia",
    });

    expect(article.type).toBe("simple");
    expect(article.variants).toHaveLength(1);
    expect(article.variants[0]!.name).toBe("Genérico");
    expect(article.variants[0]!.id).not.toBe("");
    expect(article.variants[0]!.sku).not.toBe("");
    expect(article.variants[0]!.attributes).toEqual([]);
    expect(await articles.findById("p-1")).toBe(article);
  });

  it("genera un sku distinto para cada artículo simple", async () => {
    const { commands } = await scenario();

    const first = await commands.create({
      name: "Genérico",
      categoryId: "cat-vacia",
    });
    const second = await commands.create({
      name: "Genérico",
      categoryId: "cat-vacia",
    });

    expect(first.variants[0]!.sku).not.toBe(second.variants[0]!.sku);
    expect(first.variants[0]!.id).not.toBe(second.variants[0]!.id);
  });

  it("rechaza un artículo con ejes y sin variantes en vez de inventar combinaciones", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(rejection.message).toContain("falta el valor del atributo a-talle");
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });
});

describe("ArticleCommands: variantes del artículo", () => {
  it("identifica las variantes informadas y resuelve sus valores por nombre", async () => {
    const { articles, commands } = await scenario();

    const article = await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: [{ attribute: " marca ", value: "Nike" }],
      variants: [
        {
          id: "v-m",
          name: "Remera M",
          sku: "SKU-M",
          values: [{ attribute: " TALLE ", value: "M" }],
        },
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ],
    });

    expect(article.type).toBe("variable");
    // La marca es fija: se queda en el artículo, no en las variantes.
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Nike" },
    ]);
    expect(
      article.variants.map((variant) => [variant.id, variant.name]),
    ).toEqual([
      ["v-m", "Remera M"],
      // Sin nombre propio, la variante hereda el del artículo; el id se genera.
      [expect.any(String), "Remera"],
    ]);
    expect(article.variants[1]!.id).not.toBe("");
    expect(article.variants[1]!.attributes).toEqual([
      { attributeId: "a-talle", value: "L" },
    ]);
    expect(await articles.findById("p-1")).toBe(article);
  });

  it("rechaza un valor de atributo que crea variante entre los valores del artículo", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: [...marcaDeRopa(), { attribute: "Talle", value: "M" }],
        variants: [
          { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(rejection.message).toContain(
      "el atributo a-talle crea variantes: su valor va en la variante",
    );
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un valor de atributo fijo dentro de una variante", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: [
          {
            sku: "SKU-M",
            values: [
              { attribute: "Talle", value: "M" },
              { attribute: "Marca", value: "Nike" },
            ],
          },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection.message).toContain(
      "el atributo a-marca no crea variantes: su valor va en el artículo",
    );
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un nombre de atributo desconocido dentro de una variante sin guardar nada", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: [
          { sku: "SKU-M", values: [{ attribute: "Peso", value: "200 g" }] },
        ],
      }),
    );

    expect(rejection).toBeInstanceOf(AttributeNotFoundError);
    expect(rejection).toMatchObject({ code: "ATTRIBUTE_NOT_FOUND" });
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("resuelve los valores del artículo y de las variantes con una sola lectura", async () => {
    const inner = new InMemoryAttributeRepository();
    await inner.save(new Attribute("a-marca", "Marca"));
    await inner.save(new Attribute("a-talle", "Talle", true));
    const counting = new CountingAttributeRepository(inner);
    const categories = new InMemoryCategoryRepository();
    await categories.save(new Category(ROPA, "Ropa", ["a-marca", "a-talle"]));
    const commands = new ArticleCommands(
      new InMemoryArticleRepository(),
      categories,
      counting,
    );

    await commands.create({
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ],
    });

    expect(counting.findAllCalls).toBe(1);
    expect(counting.findByIdCalls).toBe(0);
  });

  it("reemplaza el juego completo de variantes en la actualización", async () => {
    const { articles, commands } = await scenario();
    await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ],
    });

    const updated = await commands.update("p-1", {
      variants: [
        { sku: "SKU-XL", values: [{ attribute: "Talle", value: "XL" }] },
      ],
    });

    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-XL"]);
    expect(updated.variants[0]!.attributes).toEqual([
      { attributeId: "a-talle", value: "XL" },
    ]);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("conserva las variantes actuales cuando la actualización no las informa", async () => {
    const { commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

    const updated = await commands.update("p-1", {
      values: [{ attribute: "Marca", value: "Adidas" }],
    });

    expect(updated.variants.map((variant) => variant.id)).toEqual(
      stored.variants.map((variant) => variant.id),
    );
    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-M"]);
  });

  it("rechaza una lista de variantes nula en vez de tomarla como vacía", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Genérico",
        categoryId: "cat-vacia",
        variants: null as unknown as readonly [],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });

  it("rechaza un sku en blanco dentro de una variante", async () => {
    const { articles, recording, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: [{ sku: "  ", values: [{ attribute: "Talle", value: "M" }] }],
      }),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection.message).toContain(
      "el sku de la variante no puede estar vacío",
    );
    expect(recording.saved).toBe(0);
    expect(await articles.findById("p-1")).toBeNull();
  });
});
