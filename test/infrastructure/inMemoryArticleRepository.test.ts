import { describe, expect, it } from "vitest";

import Category from "../../src/core/domain/category/category.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Article from "../../src/core/domain/article/article.js";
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
    await repository.save(article);
  }

  return repository;
};

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (
  page: Awaited<ReturnType<InMemoryArticleRepository["search"]>>,
): readonly string[] => page.items.map((article) => article.id);

describe("InMemoryArticleRepository", () => {
  it("guarda y encuentra un artículo por id", async () => {
    const repository = new InMemoryArticleRepository();
    const article = articleOf("p-1", "iPhone 14");

    await repository.save(article);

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
    await repository.save(articleOf("p-1", "iPhone 14"));

    const updated = articleOf("p-1", "iPhone 15");
    await repository.save(updated);

    expect(await repository.findById("p-1")).toBe(updated);
  });

  it("deja de encontrar el artículo eliminado", async () => {
    const repository = new InMemoryArticleRepository();
    await repository.save(articleOf("p-1", "iPhone 14"));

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

    await repository.save(articleOf("p-3", "Zapatos"));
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
