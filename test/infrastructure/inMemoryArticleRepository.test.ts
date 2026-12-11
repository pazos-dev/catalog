import { describe, expect, it } from "vitest";

import { ArticleStaleError } from "../../src/core/application/article/articleErrors.js";
import Category from "../../src/core/domain/category/category.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Article from "../../src/core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../../src/core/domain/article/articleErrors.js";
import type { ArticleVariantData } from "../../src/core/domain/article/articleVariant.js";
import InMemoryArticleRepository from "../../src/infrastructure/inMemoryArticleRepository.js";

/** La categoría de los artículos de prueba: declara atributos, no los usa acá. */
const celulares = new Category("cat-cel", "Celulares", ["a-marca", "a-color"]);

/** Las definiciones que declara `celulares`, en su orden: ninguna crea variante. */
const atributos = () => [
  new Attribute("a-marca", "Marca"),
  new Attribute("a-color", "Color"),
];

/** La variante base de un artículo simple, con el sku que le toca. */
const varianteBase = (
  name: string,
  sku: string,
): readonly ArticleVariantData[] => [
  { id: `v-${sku}`, name, sku, attributes: [] },
];

/** Un artículo válido: la consulta solo lee nombres, ids y categoría. */
const articleOf = (id: string, name: string): Article =>
  articleConSku(id, name, `SKU-${id}`);

/** Un artículo con el sku pedido, para probar la búsqueda por sku de variante. */
const articleConSku = (id: string, name: string, sku: string): Article =>
  new Article({
    id: id,
    name: name,
    category: celulares,
    attributes: atributos(),
    values: [
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ],
    variants: varianteBase(name, sku),
  });

/** Guarda los artículos dados y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  articles: readonly Article[],
): Promise<InMemoryArticleRepository> => {
  const repository = new InMemoryArticleRepository();

  for (const article of articles) {
    await repository.insert(article);
  }

  return repository;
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

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (
  page: Awaited<ReturnType<InMemoryArticleRepository["search"]>>,
): readonly string[] => page.items.map((article) => article.id);

describe("InMemoryArticleRepository", () => {
  it("guarda y encuentra un artículo por id", async () => {
    const repository = new InMemoryArticleRepository();
    const article = articleOf("p-1", "iPhone 14");

    await repository.insert(article);

    expect(await repository.findById("p-1")).toBe(article);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await new InMemoryArticleRepository().findById("p-1")).toBeNull();
  });

  it("encuentra el artículo que tiene ese sku en una variante", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
      articleConSku("p-2", "iPhone 15", "SKU-2"),
    ]);

    expect(await repository.findByVariantSku("SKU-2")).toBe(
      await repository.findById("p-2"),
    );
  });

  it("devuelve null cuando ningún artículo tiene ese sku", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
    ]);

    expect(await repository.findByVariantSku("SKU-9")).toBeNull();
  });

  it("reemplaza el artículo que ya tenía ese id", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.insert(articleOf("p-1", "iPhone 14"));

    const updated = articleOf("p-1", "iPhone 15");
    await repository.update(updated, 1);

    expect(await repository.findById("p-1")).toBe(updated);
  });

  it("deja de encontrar el artículo eliminado", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.insert(articleOf("p-1", "iPhone 14"));

    await repository.remove("p-1");

    expect(await repository.findById("p-1")).toBeNull();
  });

  it("no falla al eliminar un artículo que no tiene", async () => {
    const repository = new InMemoryArticleRepository();

    await expect(repository.remove("p-9")).resolves.toBeUndefined();
    expect(await repository.findById("p-9")).toBeNull();
  });

  it("filtra por nombre sin mirar mayúsculas ni acentos", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celúlares"),
      articleOf("p-2", "Carnes"),
      articleOf("p-3", "CELULARES baratos"),
    ]);

    const page = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(idsOf(page)).toEqual(["p-1", "p-3"]);
  });

  it("ordena por nombre sin mirar mayúsculas ni acentos y desempata por id", async () => {
    const repository = await repositoryWith([
      articleOf("p-b", "ÁRBOL"),
      articleOf("p-a", "arbol"),
      articleOf("p-c", "Banana"),
      articleOf("p-d", "Zeta"),
    ]);

    const page = await repository.search({ offset: 0, limit: 20 });

    expect(idsOf(page)).toEqual(["p-a", "p-b", "p-c", "p-d"]);
  });

  it("devuelve la ventana pedida y el total de todo el filtro", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celúlares"),
      articleOf("p-2", "Celular barato"),
      articleOf("p-3", "CELULARES usados"),
      articleOf("p-4", "Carnes"),
    ]);

    const page = await repository.search({ text: "celu", offset: 1, limit: 1 });

    expect(idsOf(page)).toEqual(["p-1"]);
    expect(page.total).toBe(3);
  });

  it("no devuelve las claves de conteo cuando el filtro pide counts none (S7)", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celulares"),
      articleOf("p-2", "Carnes"),
    ]);

    const page = await repository.search({
      text: "celu",
      offset: 0,
      limit: 1,
      counts: "none",
    });

    expect(idsOf(page)).toEqual(["p-1"]);
    // Sin conteos pedidos las dos claves no viajan: media cuenta no es respuesta.
    expect(page).not.toHaveProperty("total");
    expect(page).not.toHaveProperty("catalogTotal");
  });

  it("cuenta el catálogo completo aparte del total del filtro", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celulares"),
      articleOf("p-2", "Carnes"),
    ]);

    const page = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(page.total).toBe(1);
    expect(page.catalogTotal).toBe(2);
  });

  it("deja catalogTotal intacto cuando el filtro y la ventana lo acotan", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celulares"),
      articleOf("p-2", "Carnes"),
      articleOf("p-3", "CELULARES baratos"),
      articleOf("p-4", "Zapatos"),
    ]);

    const page = await repository.search({ text: "celu", offset: 2, limit: 1 });

    expect(idsOf(page)).toEqual([]);
    expect(page.total).toBe(2);
    expect(page.catalogTotal).toBe(4);
  });

  it("cuenta el catálogo completo y sigue los altos y las bajas", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Celulares"),
      articleOf("p-2", "Carnes"),
    ]);

    await repository.remove("p-2");
    const afterRemove = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(afterRemove.total).toBe(1);
    expect(afterRemove.catalogTotal).toBe(1);

    await repository.insert(articleOf("p-3", "Zapatos"));
    const afterSave = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(afterSave.total).toBe(1);
    expect(afterSave.catalogTotal).toBe(2);
  });

  it("informa catalogTotal cero con el almacén vacío", async () => {
    const page = await new InMemoryArticleRepository().search({
      offset: 0,
      limit: 20,
    });

    expect(page.total).toBe(0);
    expect(page.catalogTotal).toBe(0);
  });

  it("devuelve la página vacía y el total cuando el offset se pasa del final", async () => {
    const repository = await repositoryWith([
      articleOf("p-1", "Carnes"),
      articleOf("p-2", "Bebidas"),
    ]);

    const page = await repository.search({ offset: 10, limit: 5 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(2);
  });
});

describe("InMemoryArticleRepository: unicidad de sku (S21)", () => {
  it("rechaza con SKU_ALREADY_EXISTS un sku que ya tiene otro artículo sin pisarlo", async () => {
    const first = articleConSku("p-1", "iPhone 14", "SKU-1");
    const repository = await repositoryWith([first]);

    const rejection = await rejectionOf(() =>
      repository.insert(articleConSku("p-2", "iPhone 15", "SKU-1")),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect(rejection).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(rejection.message).toContain("SKU-1");
    expect(await repository.findById("p-1")).toBe(first);
    expect(await repository.findById("p-2")).toBeNull();
    expect(await repository.findByVariantSku("SKU-1")).toBe(first);
    expect(
      (await repository.search({ offset: 0, limit: 20 })).catalogTotal,
    ).toBe(1);
  });

  it("acepta volver a guardar el artículo con sus propios skus", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.insert(articleConSku("p-1", "iPhone 14", "SKU-1"));

    const updated = articleConSku("p-1", "iPhone 15", "SKU-1");
    await repository.update(updated, 1);

    expect(await repository.findById("p-1")).toBe(updated);
    expect(await repository.findByVariantSku("SKU-1")).toBe(updated);
  });

  it("libera al guardar los skus que el artículo dejó de usar", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.insert(articleConSku("p-1", "iPhone 14", "SKU-1"));
    await repository.update(articleConSku("p-1", "iPhone 15", "SKU-2"), 1);

    expect(await repository.findByVariantSku("SKU-1")).toBeNull();

    // El sku liberado se puede reusar desde otro artículo.
    await repository.insert(articleConSku("p-2", "iPhone 16", "SKU-1"));

    expect((await repository.findByVariantSku("SKU-1"))?.id).toBe("p-2");
    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-1");
  });

  it("libera el sku del artículo eliminado", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
    ]);

    await repository.remove("p-1");

    expect(await repository.findByVariantSku("SKU-1")).toBeNull();

    await repository.insert(articleConSku("p-2", "iPhone 15", "SKU-1"));

    expect((await repository.findByVariantSku("SKU-1"))?.id).toBe("p-2");
  });
});

describe("InMemoryArticleRepository: colisión de id (S22)", () => {
  it("rechaza con ARTICLE_ALREADY_EXISTS un id que ya está sin pisarlo", async () => {
    const first = articleOf("p-1", "iPhone 14");
    const repository = await repositoryWith([first]);

    const rejection = await rejectionOf(() =>
      repository.insert(articleOf("p-1", "iPhone 15")),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(rejection.message).toContain("p-1");
    expect(await repository.findById("p-1")).toBe(first);
    expect(
      (await repository.search({ offset: 0, limit: 20 })).catalogTotal,
    ).toBe(1);
  });

  it("no registra el sku del alta rechazada por id repetido", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
    ]);

    const rejection = await rejectionOf(() =>
      repository.insert(articleConSku("p-1", "iPhone 15", "SKU-2")),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_ALREADY_EXISTS" });
    expect(await repository.findByVariantSku("SKU-2")).toBeNull();

    await repository.insert(articleConSku("p-2", "iPhone 15", "SKU-2"));

    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-2");
  });

  it("rechaza con ARTICLE_NOT_FOUND la actualización de un id ausente", async () => {
    const repository = await repositoryWith([articleOf("p-1", "iPhone 14")]);

    const rejection = await rejectionOf(() =>
      repository.update(articleConSku("p-9", "iPhone 15", "SKU-9"), 1),
    );

    expect(rejection).toMatchObject({ code: "ARTICLE_NOT_FOUND" });
    expect(rejection.message).toContain("p-9");
    expect(await repository.findById("p-9")).toBeNull();
    // Ni el almacén ni el índice de sku se tocan.
    expect(await repository.findByVariantSku("SKU-9")).toBeNull();
    expect(
      (await repository.search({ offset: 0, limit: 20 })).catalogTotal,
    ).toBe(1);
  });

  it("mantiene la unicidad de sku en insert y en update", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
      articleConSku("p-2", "iPhone 15", "SKU-2"),
    ]);

    expect(
      await rejectionOf(() =>
        repository.insert(articleConSku("p-3", "iPhone 16", "SKU-1")),
      ),
    ).toMatchObject({ code: "SKU_ALREADY_EXISTS" });
    expect(
      await rejectionOf(() =>
        repository.update(articleConSku("p-2", "iPhone 15", "SKU-1"), 1),
      ),
    ).toMatchObject({ code: "SKU_ALREADY_EXISTS" });

    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-2");
  });
});

/** Categoría de dos ejes: permite artículos con más de una variante. */
const dosEjes = new Category("cat-dos", "Dos ejes", ["a-talle", "a-color"]);

/** Los dos ejes crean variante: cada variante lleva un valor de cada uno. */
const atributosDeEjes = () => [
  new Attribute("a-talle", "Talle", true),
  new Attribute("a-color", "Color", true),
];

/** Un artículo con una variante por sku, todas de la misma categoría. */
const articleConSkus = (id: string, skus: readonly string[]): Article =>
  new Article({
    id: id,
    name: `Artículo ${id}`,
    category: dosEjes,
    attributes: atributosDeEjes(),
    values: [],
    variants: skus.map((sku, position) => ({
      id: `v-${id}-${position}`,
      name: `Variante ${position}`,
      sku: sku,
      attributes: [
        { attributeId: "a-talle", value: `Talle ${position}` },
        { attributeId: "a-color", value: `Color ${position}` },
      ],
    })),
  });

describe("InMemoryArticleRepository: el rechazo no toca el índice", () => {
  it("no registra a medias los skus de un rechazo", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
    ]);

    const rejection = await rejectionOf(() =>
      repository.insert(articleConSkus("p-2", ["SKU-NUEVO", "SKU-1"])),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    // El mensaje completo: el error cambió de capa, no de texto.
    expect(rejection.message).toBe("Ya existe un artículo con el sku SKU-1");
    // El primer sku del artículo rechazado no puede quedar registrado.
    expect(await repository.findByVariantSku("SKU-NUEVO")).toBeNull();
    await repository.insert(articleConSkus("p-3", ["SKU-NUEVO"]));
    expect((await repository.findByVariantSku("SKU-NUEVO"))?.id).toBe("p-3");
  });

  it("un rechazo al re-guardar conserva los skus del propio artículo", async () => {
    const repository = await repositoryWith([
      articleConSku("p-1", "iPhone 14", "SKU-1"),
      articleConSku("p-2", "iPhone 15", "SKU-2"),
    ]);

    const rejection = await rejectionOf(() =>
      repository.update(articleConSkus("p-2", ["SKU-1"]), 1),
    );

    expect(rejection).toBeInstanceOf(SkuAlreadyExistsError);
    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-2");
    // Si el índice hubiera perdido SKU-2, este alta duplicaría el sku.
    expect(
      await rejectionOf(() =>
        repository.insert(articleConSkus("p-3", ["SKU-2"])),
      ),
    ).toBeInstanceOf(SkuAlreadyExistsError);
  });

  it("deja el almacén idéntico cuando rechaza", async () => {
    const repository = await repositoryWith([
      articleConSkus("p-1", ["SKU-1", "SKU-9"]),
    ]);
    const before = await repository.search({ offset: 0, limit: 20 });

    await rejectionOf(() =>
      repository.insert(articleConSkus("p-2", ["SKU-1"])),
    );

    const after = await repository.search({ offset: 0, limit: 20 });

    expect(after.catalogTotal).toBe(before.catalogTotal);
    expect(after.items.map((article) => article.id)).toEqual(["p-1"]);
    expect((await repository.findByVariantSku("SKU-9"))?.id).toBe("p-1");
    expect(await repository.findById("p-2")).toBeNull();
  });
});

describe("InMemoryArticleRepository: revisión por artículo (S2-S4, S6)", () => {
  it("guarda la revisión 1 en el alta y la sube a 2 en la actualización", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.insert(articleConSku("p-1", "iPhone 14", "SKU-1"));

    expect((await repository.stateOf("p-1"))?.revision).toBe(1);

    const updated = articleConSku("p-1", "iPhone 15", "SKU-2");
    await repository.update(updated, 1);

    expect(await repository.stateOf("p-1")).toEqual({
      article: updated,
      revision: 2,
    });
    expect(await repository.findById("p-1")).toBe(updated);
    // El índice acompaña a la revisión: el sku viejo se libera y el nuevo se toma.
    expect(await repository.findByVariantSku("SKU-1")).toBeNull();
    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-1");
  });

  it("devuelve null en stateOf cuando no tiene el artículo", async () => {
    const repository = await repositoryWith([articleOf("p-1", "iPhone 14")]);

    expect(await repository.stateOf("p-9")).toBeNull();
  });

  it("rechaza con ARTICLE_STALE una revisión que no es la guardada sin escribir", async () => {
    const stored = articleConSku("p-1", "iPhone 14", "SKU-1");
    const repository = await repositoryWith([stored]);
    const before = await repository.search({ offset: 0, limit: 20 });

    const rejection = await rejectionOf(() =>
      repository.update(articleConSku("p-1", "iPhone 15", "SKU-2"), 2),
    );

    expect(rejection).toBeInstanceOf(ArticleStaleError);
    expect(rejection).toMatchObject({
      code: "ARTICLE_STALE",
      articleId: "p-1",
      expectedRevision: 2,
    });
    expect(rejection.message).toContain("p-1");
    // Ni el artículo ni el índice de sku se tocan: la foto vieja no escribe.
    expect(await repository.stateOf("p-1")).toEqual({
      article: stored,
      revision: 1,
    });
    expect(await repository.findByVariantSku("SKU-1")).toBe(stored);
    expect(await repository.findByVariantSku("SKU-2")).toBeNull();
    expect(await repository.search({ offset: 0, limit: 20 })).toEqual(before);
  });

  it("rechaza con ARTICLE_STALE antes que con SKU_ALREADY_EXISTS y deja el índice intacto", async () => {
    const first = articleConSku("p-1", "iPhone 14", "SKU-1");
    const second = articleConSku("p-2", "iPhone 15", "SKU-2");
    const repository = await repositoryWith([first, second]);

    // Revisión vencida **y** un sku que ya es de otro artículo: la foto vieja gana,
    // porque el sku puede estar tomado justamente por el cambio del otro (S6).
    const rejection = await rejectionOf(() =>
      repository.update(articleConSku("p-2", "iPhone 16", "SKU-1"), 2),
    );

    expect(rejection).toBeInstanceOf(ArticleStaleError);
    expect(rejection).toMatchObject({
      code: "ARTICLE_STALE",
      articleId: "p-2",
      expectedRevision: 2,
    });
    expect(await repository.stateOf("p-2")).toEqual({
      article: second,
      revision: 1,
    });
    expect((await repository.findByVariantSku("SKU-1"))?.id).toBe("p-1");
    expect((await repository.findByVariantSku("SKU-2"))?.id).toBe("p-2");
  });
});
