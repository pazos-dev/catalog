import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "../../../../src/core/application/category/categoryErrors.js";
import ArticleCommands, {
  type CreateArticleInput,
  type UpdateArticleExpectation,
} from "../../../../src/core/application/article/articleCommands.js";
import {
  ArticleStaleError,
  AttributeNotFoundError,
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  VariantNotFoundError,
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
import type { ArticleState } from "../../../../src/core/domain/article/articleRepository.js";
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

/** La revisión guardada del artículo: el que edita la lee antes de escribir (S3). */
const revisionOf = async (
  articles: InMemoryArticleRepository,
  id: string,
): Promise<number> => {
  const state = await articles.stateOf(id);

  if (state === null) {
    throw new Error(`se esperaba el artículo ${id} guardado`);
  }

  return state.revision;
};

/**
 * La expectativa que arma el que edita: lee el estado y exige su revisión (S3, S4).
 *
 * Leerla antes de cada escritura es lo que hace un formulario de edición de verdad;
 * las pruebas que fuerzan el conflicto arman la revisión a mano.
 */
const expectativaDe = async (
  articles: InMemoryArticleRepository,
  id: string,
): Promise<UpdateArticleExpectation> => ({
  expectedRevision: await revisionOf(articles, id),
});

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

  async stateOf(id: string): Promise<ArticleState | null> {
    return this._inner.stateOf(id);
  }

  async insert(article: Article): Promise<void> {
    this._saved += 1;
    await this._inner.insert(article);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    this._saved += 1;
    await this._inner.update(article, expectedRevision);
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

  async stateOf(id: string): Promise<ArticleState | null> {
    return this._inner.stateOf(id);
  }

  async insert(article: Article): Promise<void> {
    await this._inner.insert(article);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    await this._inner.update(article, expectedRevision);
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
 * Adaptador real que retiene la respuesta de la lectura de artículos.
 *
 * Abre la ventana exacta de S23: cuando el motor ya armó el artículo y espera la
 * lectura, el llamador todavía tiene su entrada viva y puede mutarla.
 */
class GatedArticleRepository implements ArticleRepository {
  private readonly _inner: InMemoryArticleRepository;
  private readonly _reading: Promise<void>;
  private _asked: () => void = () => {};
  private _release: () => void = () => {};

  constructor(inner: InMemoryArticleRepository) {
    this._inner = inner;
    this._reading = new Promise((resolve) => {
      this._asked = resolve;
    });
  }

  /** Resuelve cuando el caso de uso ya pidió la lectura y quedó esperándola. */
  get reading(): Promise<void> {
    return this._reading;
  }

  /** Libera la lectura retenida. */
  release(): void {
    this._release();
  }

  async findById(id: string): Promise<Article | null> {
    const found = await this._inner.findById(id);
    const gate = new Promise<void>((resolve) => {
      this._release = resolve;
    });

    this._asked();
    await gate;

    return found;
  }

  // La revisión se lee sin retenerla: la ventana que importa es la de la lectura
  // que el caso de uso usa para armar el artículo.
  async stateOf(id: string): Promise<ArticleState | null> {
    return this._inner.stateOf(id);
  }

  async insert(article: Article): Promise<void> {
    await this._inner.insert(article);
  }

  async update(article: Article, expectedRevision: number): Promise<void> {
    await this._inner.update(article, expectedRevision);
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
 * Adaptador real que retiene la respuesta de la lectura de categorías.
 *
 * Abre la ventana del primer `await` del alta: cuando el motor ya copió su
 * entrada y espera la categoría, el llamador todavía tiene su entrada viva y
 * puede mutarla antes de que el motor resuelva los valores.
 */
class GatedCategoryRepository implements CategoryRepository {
  private readonly _inner: InMemoryCategoryRepository;
  private readonly _reading: Promise<void>;
  private _asked: () => void = () => {};
  private _release: () => void = () => {};

  constructor(inner: InMemoryCategoryRepository) {
    this._inner = inner;
    this._reading = new Promise((resolve) => {
      this._asked = resolve;
    });
  }

  /** Resuelve cuando el caso de uso ya pidió la lectura y quedó esperándola. */
  get reading(): Promise<void> {
    return this._reading;
  }

  /** Libera la lectura retenida. */
  release(): void {
    this._release();
  }

  async findById(id: string): Promise<Category | null> {
    const found = await this._inner.findById(id);
    const gate = new Promise<void>((resolve) => {
      this._release = resolve;
    });

    this._asked();
    await gate;

    return found;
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

    const updated = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      await expectativaDe(articles, "p-1"),
    );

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

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { name: "iPhone 15" },
        await expectativaDe(articles, "p-1"),
      ),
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

    const updated = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      await expectativaDe(articles, "p-1"),
    );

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

    const updated = await commands.update(
      "p-1",
      {
        values: [
          { attribute: " marca ", value: "Samsung" },
          { attribute: "COLOR", value: "Blanco" },
        ],
      },
      await expectativaDe(articles, "p-1"),
    );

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

    const updated = await commands.update(
      "p-1",
      { categoryId: "cat-tablets" },
      await expectativaDe(articles, "p-1"),
    );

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
    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { categoryId: "cat-simple" },
        await expectativaDe(articles, "p-1"),
      ),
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
    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        {
          categoryId: "cat-completa",
          values: valores(),
        },
        await expectativaDe(articles, "p-1"),
      ),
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

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        {
          values: [{ attribute: "Peso", value: "200 g" }],
        },
        await expectativaDe(articles, "p-1"),
      ),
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

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { name: null as unknown as string },
        await expectativaDe(articles, "p-1"),
      ),
    );

    expect(rejection).toBeInstanceOf(InvalidArticleError);
    expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    expect((await articles.findById("p-1"))?.name).toBe("iPhone 14");
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza actualizar un artículo que no existe sin tocar los atributos", async () => {
    const { attributes, articles, commands } = await scenario();

    const rejection = await rejectionOf(() =>
      commands.update(
        "p-9",
        {
          values: [{ attribute: "Peso", value: "200 g" }],
        },
        { expectedRevision: 1 },
      ),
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

    const updated = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      await expectativaDe(articles, "p-1"),
    );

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

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-2",
        {
          variants: [
            { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
          ],
        },
        await expectativaDe(articles, "p-2"),
      ),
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
    const updated = await commands.update(
      "p-1",
      {
        name: "Remera manga corta",
      },
      await expectativaDe(articles, "p-1"),
    );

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

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-2",
        {
          variants: [
            { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
          ],
        },
        await expectativaDe(articles, "p-2"),
      ),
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

  it("fija el juego resultante con la lista informada de variantes", async () => {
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

    const updated = await commands.update(
      "p-1",
      {
        variants: [
          { sku: "SKU-XL", values: [{ attribute: "Talle", value: "XL" }] },
        ],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-XL"]);
    expect(updated.variants[0]!.attributes).toEqual([
      { attributeId: "a-talle", value: "XL" },
    ]);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("conserva las variantes actuales cuando la actualización no las informa", async () => {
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

    const updated = await commands.update(
      "p-1",
      {
        values: [{ attribute: "Marca", value: "Adidas" }],
      },
      await expectativaDe(articles, "p-1"),
    );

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

  it("conserva las listas y los valores nulos hasta que el guard los rechaza", async () => {
    const { articles, recording, commands } = await scenario();

    const listaDeValoresNula = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Genérico",
        categoryId: "cat-vacia",
        values: null as unknown as readonly [],
      }),
    );
    const listaDeVariantesNula = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: null as unknown as readonly [],
      }),
    );
    const valoresDeVarianteNulos = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "Remera",
        categoryId: ROPA,
        values: marcaDeRopa(),
        variants: [{ values: null as unknown as readonly [] }],
      }),
    );

    for (const rejection of [
      listaDeValoresNula,
      listaDeVariantesNula,
      valoresDeVarianteNulos,
    ]) {
      expect(rejection).toBeInstanceOf(InvalidArticleError);
      expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    }

    // Ninguna forma inválida llega al puerto ni deja un artículo escrito.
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

describe("ArticleCommands: la actualización conserva la identidad de las variantes", () => {
  /** Una remera de `Ropa` con dos variantes que llevan id, nombre y sku propios. */
  const remera = async (commands: ArticleCommands): Promise<Article> =>
    commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        {
          id: "v-m",
          name: "Remera M",
          sku: "SKU-M",
          values: [{ attribute: "Talle", value: "M" }],
        },
        {
          id: "v-l",
          name: "Remera L",
          sku: "SKU-L",
          values: [{ attribute: "Talle", value: "L" }],
        },
      ],
    });

  it("conserva el id y el sku de la variante que ya existe cuando no se informan", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await remera(commands);
    const writesAfterCreate = recording.saved;

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-m" }],
      },
      await expectativaDe(articles, "p-1"),
    );

    // La variante se mueve con su identidad: no es un borrado y un alta nueva.
    expect(updated.variants.map((variant) => variant.id)).toEqual(["v-m"]);
    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-M"]);
    expect(updated.variants[0]!.sku).toBe(stored.variants[0]!.sku);
    expect(recording.saved).toBe(writesAfterCreate + 1);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("conserva el nombre propio de la variante y no le pone el del artículo", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-m" }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.name).toBe("Remera");
    expect(updated.variants[0]!.name).toBe("Remera M");
  });

  it("conserva los valores de la variante cuando no se informan", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-l" }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants[0]!.attributes).toEqual([
      { attributeId: "a-talle", value: "L" },
    ]);
  });

  it("reemplaza los valores informados de la variante que ya existe", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-m", values: [{ attribute: "Talle", value: "S" }] }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants.map((variant) => variant.id)).toEqual(["v-m"]);
    expect(updated.variants[0]!.sku).toBe("SKU-M");
    expect(updated.variants[0]!.attributes).toEqual([
      { attributeId: "a-talle", value: "S" },
    ]);
  });

  it("reemplaza el nombre y el sku informados de la variante que ya existe", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-m", name: "Remera chica", sku: "SKU-S" }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants.map((variant) => variant.id)).toEqual(["v-m"]);
    expect(updated.variants[0]!.name).toBe("Remera chica");
    expect(updated.variants[0]!.sku).toBe("SKU-S");
  });

  it("genera el id y el sku de la variante que no informa id", async () => {
    const { articles, commands } = await scenario();
    const stored = await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ values: [{ attribute: "Talle", value: "XL" }] }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants).toHaveLength(1);
    expect(updated.variants[0]!.id).not.toBe("");
    expect(updated.variants[0]!.id).not.toBe(stored.variants[0]!.id);
    expect(updated.variants[0]!.id).not.toBe(stored.variants[1]!.id);
    expect(updated.variants[0]!.sku).not.toBe("");
    expect(updated.variants[0]!.sku).not.toBe("SKU-M");
    expect(updated.variants[0]!.sku).not.toBe("SKU-L");
    expect(updated.variants[0]!.name).toBe("Remera");
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("rechaza un id de variante que no pertenece al artículo sin escribir", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await remera(commands);
    const writesAfterCreate = recording.saved;

    const rejection = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { variants: [{ id: "v-ajena" }] },
        await expectativaDe(articles, "p-1"),
      ),
    );

    expect(rejection).toBeInstanceOf(VariantNotFoundError);
    expect(rejection).toMatchObject({
      code: "VARIANT_NOT_FOUND",
      articleId: "p-1",
      variantId: "v-ajena",
    });
    expect(rejection.message).toBe(
      "No existe la variante v-ajena en el artículo p-1",
    );
    expect(recording.saved).toBe(writesAfterCreate);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("quita las variantes guardadas que no se informan", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);

    const updated = await commands.update(
      "p-1",
      {
        variants: [{ id: "v-l" }],
      },
      await expectativaDe(articles, "p-1"),
    );

    expect(updated.variants.map((variant) => variant.id)).toEqual(["v-l"]);
    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-L"]);
    expect(await articles.findById("p-1")).toBe(updated);
  });

  it("sigue generando la identidad de la variante en el alta", async () => {
    const { commands } = await scenario();

    const article = await commands.create({
      id: "p-2",
      name: "Buzo",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [{ values: [{ attribute: "Talle", value: "M" }] }],
    });

    expect(article.variants[0]!.id).not.toBe("");
    expect(article.variants[0]!.sku).not.toBe("");
    // Sin nombre propio, la variante del alta hereda el del artículo.
    expect(article.variants[0]!.name).toBe("Buzo");
  });
});

describe("ArticleCommands: alta idempotente por contenido (S23)", () => {
  /** Un alta de la categoría sin ejes: el contenido es lo único que cambia. */
  const alta = (
    extra: Partial<CreateArticleInput> = {},
  ): CreateArticleInput => ({
    id: "p-1",
    name: "iPhone 14",
    categoryId: CELULARES,
    values: valores(),
    ...extra,
  });

  /** Las variantes de `Ropa` sin sku: el motor genera uno en cada alta. */
  const variantesSinSku = () => [
    { values: [{ attribute: "Talle", value: "M" }] },
    { values: [{ attribute: "Talle", value: "L" }] },
  ];

  /** Un alta de `Ropa` con las variantes pedidas. */
  const altaConVariantes = (
    variants: NonNullable<CreateArticleInput["variants"]>,
  ): CreateArticleInput => ({
    id: "p-1",
    name: "Remera",
    categoryId: ROPA,
    values: marcaDeRopa(),
    variants,
  });

  it("devuelve el guardado en un reintento idéntico sin escribir de nuevo", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(alta());
    const writesAfterFirst = recording.saved;
    const pageAfterFirst = await articles.search({ offset: 0, limit: 20 });

    // El mismo contenido con los valores al revés: la request es un multiconjunto.
    const retry = await commands.create(alta({ values: valores().reverse() }));

    expect(writesAfterFirst).toBe(1);
    // El reintento no llega a `insert`: la idempotencia se resuelve en el motor.
    expect(recording.saved).toBe(writesAfterFirst);
    expect(retry.name).toBe("iPhone 14");
    expect(await articles.findById("p-1")).toBe(stored);
    const pageAfterRetry = await articles.search({ offset: 0, limit: 20 });

    expect(pageAfterRetry.catalogTotal).toBe(1);
    expect(pageAfterRetry.items).toEqual(pageAfterFirst.items);
  });

  it("devuelve la instancia guardada en vez de armar un artículo nuevo", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create(alta());

    const retry = await commands.create(alta());

    expect(retry).toBe(stored);
    // Ni el id ni el sku generados se renuevan: son los del artículo guardado.
    expect(retry.variants[0]!.id).toBe(stored.variants[0]!.id);
    expect(retry.variants[0]!.sku).toBe(stored.variants[0]!.sku);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el mismo id cuando cambia el nombre informado de una variante", async () => {
    const { commands } = await scenario();

    await commands.create(
      altaConVariantes([
        { name: "Remera M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );

    // El nombre de la variante lo informó el llamador: cambiarlo cambia la request.
    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { name: "Remera L", values: [{ attribute: "Talle", value: "M" }] },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
  });

  it("rechaza cuando dos variantes informadas reclaman la misma guardada", async () => {
    const { commands } = await scenario();

    await commands.create(
      altaConVariantes([
        { id: "v-1", values: [{ attribute: "Talle", value: "M" }] },
        { id: "v-2", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );

    // Una guardada satisface a una sola informada: la segunda no tiene con qué.
    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { id: "v-1", values: [{ attribute: "Talle", value: "M" }] },
          { id: "v-1", values: [{ attribute: "Talle", value: "M" }] },
        ]),
      ),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
  });

  it("sigue siendo idempotente cuando el nombre de la variante no cambia", async () => {
    const { recording, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        { name: "Remera M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    const retry = await commands.create(
      altaConVariantes([
        { name: "Remera M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );

    expect(retry).toBe(stored);
    expect(recording.saved).toBe(writesAfterFirst);
  });

  it("sigue rechazando el mismo id con otro nombre", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(alta());

    const rejection = await rejectionOf(() =>
      commands.create(alta({ name: "iPhone 15" })),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(rejection.message).toContain("p-1");
    // Un contenido distinto no se escribe: el artículo guardado queda intacto.
    expect(recording.saved).toBe(1);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("sigue rechazando el mismo id con otro valor de atributo", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(alta());

    const rejection = await rejectionOf(() =>
      commands.create(
        alta({
          values: [
            { attribute: "Marca", value: "Samsung" },
            { attribute: "Color", value: "Negro" },
          ],
        }),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(1);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("es idempotente con las mismas variantes sin sku informado", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(altaConVariantes(variantesSinSku()));
    const writesAfterFirst = recording.saved;

    // Las variantes al revés y sin sku: los skus generados no se comparan.
    const retry = await commands.create(
      altaConVariantes([...variantesSinSku()].reverse()),
    );

    expect(retry).toBe(stored);
    expect(recording.saved).toBe(writesAfterFirst);
    expect(retry.variants.map((variant) => variant.sku)).toEqual(
      stored.variants.map((variant) => variant.sku),
    );
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("sigue rechazando el mismo id con skus informados distintos", async () => {
    const { articles, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        {
          sku: "SKU-M",
          values: [{ attribute: "Talle", value: "M" }],
        },
      ]),
    );

    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          {
            sku: "SKU-M2",
            values: [{ attribute: "Talle", value: "M" }],
          },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("no aplica sin id: dos altas idénticas guardan dos artículos", async () => {
    const { articles, commands } = await scenario();
    const input: CreateArticleInput = {
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    };

    const first = await commands.create(input);
    const second = await commands.create(input);

    expect(second).not.toBe(first);
    expect(second.id).not.toBe(first.id);
    expect((await articles.search({ offset: 0, limit: 20 })).catalogTotal).toBe(
      2,
    );
  });

  it("devuelve el guardado en un reintento idéntico con el sku de la variante informado", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    // El sku informado coincide con el guardado: la request es la misma.
    const retry = await commands.create(
      altaConVariantes([
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );

    expect(retry).toBe(stored);
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el reintento que cruza los skus informados entre variantes", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
        { sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    // Los mismos valores y los mismos skus, pero cada sku en la otra variante.
    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { sku: "SKU-L", values: [{ attribute: "Talle", value: "M" }] },
          { sku: "SKU-M", values: [{ attribute: "Talle", value: "L" }] },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el reintento que cruza los nombres informados entre variantes", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        { name: "Remera M", values: [{ attribute: "Talle", value: "M" }] },
        { name: "Remera L", values: [{ attribute: "Talle", value: "L" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { name: "Remera L", values: [{ attribute: "Talle", value: "M" }] },
          { name: "Remera M", values: [{ attribute: "Talle", value: "L" }] },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el reintento que cruza los ids informados entre variantes", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create(
      altaConVariantes([
        { id: "v-m", values: [{ attribute: "Talle", value: "M" }] },
        { id: "v-l", values: [{ attribute: "Talle", value: "L" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { id: "v-l", values: [{ attribute: "Talle", value: "M" }] },
          { id: "v-m", values: [{ attribute: "Talle", value: "L" }] },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el reintento con una sola variante cuando el guardado tiene dos del mismo valor", async () => {
    const { articles, recording, commands } = await scenario();
    // Dos variantes con el mismo juego de valores: solo las distingue el sku.
    const stored = await commands.create(
      altaConVariantes([
        { sku: "SKU-1", values: [{ attribute: "Talle", value: "M" }] },
        { sku: "SKU-2", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );
    const writesAfterFirst = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.create(
        altaConVariantes([
          { sku: "SKU-1", values: [{ attribute: "Talle", value: "M" }] },
        ]),
      ),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("rechaza el mismo contenido en otra categoría", async () => {
    const { articles, recording, commands } = await scenario();
    // `Celulares` y `Tablets` declaran los mismos atributos: lo resuelto es igual
    // y lo único que cambia es la categoría informada.
    const stored = await commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });
    const writesAfterFirst = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.create({
        id: "p-1",
        name: "iPhone 14",
        categoryId: "cat-tablets",
        values: valores(),
      }),
    );

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(recording.saved).toBe(writesAfterFirst);
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("no lee la variante del llamador después de esperar al repositorio", async () => {
    const { articles, categories, attributes } = await scenario();
    const plain = new ArticleCommands(articles, categories, attributes);
    const stored = await plain.create(
      altaConVariantes([
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );
    const gated = new GatedArticleRepository(articles);
    const commands = new ArticleCommands(gated, categories, attributes);
    const informada = {
      sku: "OTRO",
      values: [{ attribute: "Talle", value: "M" }],
    };
    const pending = commands.create(altaConVariantes([informada]));

    await gated.reading;
    // El llamador muta su variante mientras el caso de uso espera la lectura.
    informada.sku = "SKU-M";
    gated.release();

    const rejection = await rejectionOf(() => pending);

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("no lee los valores del llamador después de esperar a la categoría", async () => {
    const { articles, categories, attributes } = await scenario();
    const plain = new ArticleCommands(articles, categories, attributes);
    const stored = await plain.create(alta());
    const gated = new GatedCategoryRepository(categories);
    const commands = new ArticleCommands(articles, gated, attributes);
    const informados = [
      { attribute: "Marca", value: "Samsung" },
      { attribute: "Color", value: "Negro" },
    ];
    const pending = commands.create(alta({ values: informados }));

    await gated.reading;
    // El llamador muta su valor mientras el caso de uso espera la categoría:
    // la request mutada parece idéntica a la guardada.
    informados[0]!.value = "Apple";
    gated.release();

    const rejection = await rejectionOf(() => pending);

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("no lee los valores de la variante del llamador después de esperar a la categoría", async () => {
    const { articles, categories, attributes } = await scenario();
    const plain = new ArticleCommands(articles, categories, attributes);
    const stored = await plain.create(
      altaConVariantes([
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ]),
    );
    const gated = new GatedCategoryRepository(categories);
    const commands = new ArticleCommands(articles, gated, attributes);
    const informada = {
      sku: "SKU-M",
      values: [{ attribute: "Talle", value: "L" }],
    };
    const pending = commands.create(altaConVariantes([informada]));

    await gated.reading;
    // El llamador muta su variante mientras el caso de uso espera la categoría.
    informada.values[0]!.value = "M";
    gated.release();

    const rejection = await rejectionOf(() => pending);

    expect(rejection).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await articles.findById("p-1")).toBe(stored);
  });

  it("dos altas simultáneas e idénticas dejan un artículo y un rechazo", async () => {
    const { articles, categories, attributes } = await scenario();
    const commands = new ArticleCommands(
      new RacingArticleRepository(articles),
      categories,
      attributes,
    );
    const input = altaConVariantes(variantesSinSku());

    const results = await Promise.allSettled([
      commands.create(input),
      commands.create(input),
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
    // Límite declarado de S23: la idempotencia cubre reintentos, no arribos
    // simultáneos; la garantía dura la sigue dando `insert`.
    expect(rejected[0]?.reason).toBeInstanceOf(ArticleAlreadyExistsError);
    expect(rejected[0]?.reason).toMatchObject({
      code: "ARTICLE_ALREADY_EXISTS",
    });
    const page = await articles.search({ offset: 0, limit: 20 });

    expect(page.catalogTotal).toBe(1);
    expect(page.items[0]).toBe(fulfilled[0]?.value);
  });
});

describe("ArticleCommands: la entrada de la actualización se copia antes de esperar", () => {
  /** Guarda un artículo de `Celulares` con el caso de uso simple. */
  const celular = async (
    articles: InMemoryArticleRepository,
    categories: InMemoryCategoryRepository,
    attributes: InMemoryAttributeRepository,
  ): Promise<Article> =>
    new ArticleCommands(articles, categories, attributes).create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

  /** Guarda una remera de `Ropa` con una sola variante. */
  const remera = async (
    articles: InMemoryArticleRepository,
    categories: InMemoryCategoryRepository,
    attributes: InMemoryAttributeRepository,
  ): Promise<Article> =>
    new ArticleCommands(articles, categories, attributes).create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });

  it("no lee los valores del llamador después de esperar al artículo", async () => {
    const { articles, categories, attributes } = await scenario();
    const stored = await celular(articles, categories, attributes);
    const gated = new GatedArticleRepository(articles);
    const commands = new ArticleCommands(gated, categories, attributes);
    const informados = [
      { attribute: "Marca", value: "Samsung" },
      { attribute: "Color", value: "Blanco" },
    ];
    const pending = commands.update(
      "p-1",
      { values: informados },
      await expectativaDe(articles, "p-1"),
    );

    await gated.reading;
    // El llamador muta sus valores mientras el caso de uso espera la lectura.
    informados[0]!.value = "Apple";
    informados[1]!.value = "Negro";
    gated.release();

    const updated = await pending;

    // Se valida y se guarda lo que llegó, no lo que el llamador dejó después.
    expect(updated.attributes).toEqual([
      { attributeId: "a-marca", value: "Samsung" },
      { attributeId: "a-color", value: "Blanco" },
    ]);
    expect((await articles.findById("p-1"))?.attributes).toEqual(
      updated.attributes,
    );
    expect(updated).not.toBe(stored);
  });

  it("no lee los valores de la variante del llamador después de esperar a la categoría", async () => {
    const { articles, categories, attributes } = await scenario();
    const stored = await remera(articles, categories, attributes);
    const gated = new GatedCategoryRepository(categories);
    const commands = new ArticleCommands(articles, gated, attributes);
    const informada = {
      sku: "SKU-L",
      values: [{ attribute: "Talle", value: "L" }],
    };
    const pending = commands.update(
      "p-1",
      { variants: [informada] },
      await expectativaDe(articles, "p-1"),
    );

    await gated.reading;
    // El llamador muta su variante mientras el caso de uso espera la categoría.
    informada.sku = "OTRO";
    informada.values[0]!.value = "XL";
    gated.release();

    const updated = await pending;

    expect(updated.variants.map((variant) => variant.sku)).toEqual(["SKU-L"]);
    expect(updated.variants[0]!.attributes).toEqual([
      { attributeId: "a-talle", value: "L" },
    ]);
    expect(await articles.findById("p-1")).toBe(updated);
    expect(stored.variants[0]!.sku).toBe("SKU-M");
  });

  it("conserva las listas y los valores nulos hasta que el guard los rechaza", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        { sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
      ],
    });
    const writesAfterCreate = recording.saved;

    const listaDeValoresNula = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { values: null as unknown as readonly [] },
        await expectativaDe(articles, "p-1"),
      ),
    );
    const listaDeVariantesNula = await rejectionOf(async () =>
      commands.update(
        "p-1",
        { variants: null as unknown as readonly [] },
        await expectativaDe(articles, "p-1"),
      ),
    );
    const valoresDeVarianteNulos = await rejectionOf(async () =>
      commands.update(
        "p-1",
        {
          variants: [{ values: null as unknown as readonly [] }],
        },
        await expectativaDe(articles, "p-1"),
      ),
    );

    for (const rejection of [
      listaDeValoresNula,
      listaDeVariantesNula,
      valoresDeVarianteNulos,
    ]) {
      expect(rejection).toBeInstanceOf(InvalidArticleError);
      expect(rejection).toMatchObject({ code: "ARTICLE_INVALID" });
    }

    // Ningún nulo llega al puerto: no se toma como omitido ni deja otra escritura.
    expect(recording.saved).toBe(writesAfterCreate);
    expect(await articles.findById("p-1")).toBe(stored);
  });
});

describe("ArticleCommands: la actualización exige la revisión (S2-S6)", () => {
  /** Un celular guardado: el artículo que editan los casos de revisión. */
  const celular = async (commands: ArticleCommands): Promise<Article> =>
    commands.create({
      id: "p-1",
      name: "iPhone 14",
      categoryId: CELULARES,
      values: valores(),
    });

  /** Una remera guardada con dos variantes que llevan id y sku propios. */
  const remera = async (commands: ArticleCommands): Promise<Article> =>
    commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        {
          id: "v-m",
          sku: "SKU-M",
          values: [{ attribute: "Talle", value: "M" }],
        },
        {
          id: "v-l",
          sku: "SKU-L",
          values: [{ attribute: "Talle", value: "L" }],
        },
      ],
    });

  /** El juego de variantes que reemplaza el de `remera()`: mueve la M a la S. */
  const variantesMovidas = () => [
    { id: "v-m", values: [{ attribute: "Talle", value: "S" }] },
    { id: "v-l" },
  ];

  it("sube la revisión en la escritura que se guarda", async () => {
    const { articles, commands } = await scenario();
    await celular(commands);

    // El que edita lee el estado: la revisión del alta es 1 (S2, S3).
    expect((await articles.stateOf("p-1"))?.revision).toBe(1);

    const updated = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      await expectativaDe(articles, "p-1"),
    );

    expect(await articles.findById("p-1")).toBe(updated);
    expect((await articles.stateOf("p-1"))?.revision).toBe(2);
  });

  it("rechaza con ARTICLE_STALE una revisión vencida sin escribir nada", async () => {
    const { articles, recording, commands } = await scenario();
    const stored = await celular(commands);
    const writesAfterCreate = recording.saved;

    const rejection = await rejectionOf(() =>
      commands.update("p-1", { name: "iPhone 15" }, { expectedRevision: 9 }),
    );

    expect(rejection).toBeInstanceOf(ArticleStaleError);
    expect(rejection).toMatchObject({
      code: "ARTICLE_STALE",
      articleId: "p-1",
      expectedRevision: 9,
    });
    expect(rejection.message).toContain("p-1");
    // El intento llega al adaptador, que lo rechaza sin escribir ni subir la revisión.
    expect(recording.saved).toBe(writesAfterCreate + 1);
    expect(await articles.findById("p-1")).toBe(stored);
    expect((await articles.stateOf("p-1"))?.revision).toBe(1);
  });

  it("devuelve lo guardado en el reintento de una actualización que ya se aplicó", async () => {
    const { articles, commands } = await scenario();
    await celular(commands);
    const expectativa = await expectativaDe(articles, "p-1");
    const applied = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      expectativa,
    );

    // El reintento llega con la misma foto vieja: el adaptador lo rechaza por
    // revisión y el motor reconoce que esa actualización ya está guardada (S5).
    const retry = await commands.update(
      "p-1",
      { name: "iPhone 15" },
      expectativa,
    );

    expect(retry).toBe(applied);
    expect(retry.name).toBe("iPhone 15");
    expect(await articles.findById("p-1")).toBe(applied);
    // No se escribió: la revisión es la que dejó la escritura que sí se guardó.
    expect((await articles.stateOf("p-1"))?.revision).toBe(2);
  });

  it("reconoce el reintento de una actualización de variantes ya aplicada", async () => {
    const { articles, commands } = await scenario();
    await remera(commands);
    const expectativa = await expectativaDe(articles, "p-1");
    const applied = await commands.update(
      "p-1",
      { variants: variantesMovidas() },
      expectativa,
    );

    const retry = await commands.update(
      "p-1",
      { variants: variantesMovidas() },
      expectativa,
    );

    expect(retry).toBe(applied);
    expect(retry.variants.map((variant) => variant.sku)).toEqual([
      "SKU-M",
      "SKU-L",
    ]);
    expect((await articles.stateOf("p-1"))?.revision).toBe(2);
  });

  it("sigue rechazando con ARTICLE_STALE el conflicto real", async () => {
    const { articles, commands } = await scenario();
    await celular(commands);
    const vieja = await expectativaDe(articles, "p-1");

    // Otro escritor cambia el artículo con la revisión al día.
    const otro = await commands.update("p-1", { name: "iPhone 15" }, vieja);

    // Nuestro reintento pide otra cosa sobre la foto vieja: no es el mismo cambio.
    const rejection = await rejectionOf(() =>
      commands.update("p-1", { name: "iPhone 16" }, vieja),
    );

    expect(rejection).toBeInstanceOf(ArticleStaleError);
    expect(rejection).toMatchObject({
      code: "ARTICLE_STALE",
      articleId: "p-1",
      expectedRevision: 1,
    });
    expect(await articles.findById("p-1")).toBe(otro);
    expect((await articles.stateOf("p-1"))?.revision).toBe(2);
  });
});

describe("ArticleCommands: el reintento no se confunde con un cambio ajeno (S5, L7)", () => {
  it("no toma por aplicado un cambio de sku que no llegó a guardarse", async () => {
    const { articles, commands } = await scenario();
    await commands.create({
      id: "p-1",
      name: "Remera",
      categoryId: ROPA,
      values: marcaDeRopa(),
      variants: [
        {
          id: "v-m",
          sku: "SKU-M",
          values: [{ attribute: "Talle", value: "M" }],
        },
        {
          id: "v-l",
          sku: "SKU-L",
          values: [{ attribute: "Talle", value: "L" }],
        },
      ],
    });
    const stale = await expectativaDe(articles, "p-1");

    // Otro escritor cambia el artículo: la revisión sube y el sku que se pide
    // abajo nunca se guardó, así que ese cambio no puede darse por aplicado.
    await commands.update("p-1", { name: "Remera nueva" }, stale);

    const rejection = await rejectionOf(() =>
      commands.update(
        "p-1",
        { variants: [{ id: "v-m", sku: "SKU-S" }, { id: "v-l" }] },
        stale,
      ),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_STALE" });
    expect(await articles.findByVariantSku("SKU-S")).toBeNull();
  });
});
