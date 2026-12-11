import { describe, expect, it } from "vitest";

import Category from "../../src/core/domain/category/category.js";
import InMemoryCategoryRepository from "../../src/infrastructure/inMemoryCategoryRepository.js";

/** Guarda las categorías dadas y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  categories: readonly Category[],
): Promise<InMemoryCategoryRepository> => {
  const repository = new InMemoryCategoryRepository();

  for (const category of categories) {
    await repository.save(category);
  }

  return repository;
};

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (
  page: Awaited<ReturnType<InMemoryCategoryRepository["search"]>>,
): readonly string[] => page.items.map((category) => category.id);

describe("InMemoryCategoryRepository", () => {
  it("guarda y encuentra una categoría por id", async () => {
    const repository = new InMemoryCategoryRepository();
    const category = new Category("cat-1", "Carnes");

    await repository.save(category);

    expect(await repository.findById("cat-1")).toBe(category);
  });

  it("devuelve null cuando no la tiene", async () => {
    expect(await new InMemoryCategoryRepository().findById("cat-1")).toBeNull();
  });

  it("reemplaza la categoría que ya tenía ese id", async () => {
    const repository = new InMemoryCategoryRepository();
    await repository.save(new Category("cat-1", "Carnes"));

    const updated = new Category("cat-1", "Bebidas", ["a1"]);
    await repository.save(updated);

    expect(await repository.findById("cat-1")).toBe(updated);
  });

  it("deja de encontrar la categoría eliminada", async () => {
    const repository = new InMemoryCategoryRepository();
    await repository.save(new Category("cat-1", "Carnes"));

    await repository.remove("cat-1");

    expect(await repository.findById("cat-1")).toBeNull();
  });

  it("no falla al eliminar una categoría que no tiene", async () => {
    const repository = new InMemoryCategoryRepository();

    await expect(repository.remove("cat-9")).resolves.toBeUndefined();
    expect(await repository.findById("cat-9")).toBeNull();
  });

  it("filtra por nombre sin mirar mayúsculas ni acentos", async () => {
    const repository = await repositoryWith([
      new Category("cat-1", "Celúlares"),
      new Category("cat-2", "Carnes"),
      new Category("cat-3", "CELULARES baratos"),
    ]);

    const page = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(idsOf(page)).toEqual(["cat-1", "cat-3"]);
  });

  it("ordena por nombre sin mirar mayúsculas ni acentos y desempata por id", async () => {
    const repository = await repositoryWith([
      new Category("cat-b", "ÁRBOL"),
      new Category("cat-a", "arbol"),
      new Category("cat-c", "Banana"),
      new Category("cat-d", "Zeta"),
    ]);

    const page = await repository.search({ offset: 0, limit: 20 });

    expect(idsOf(page)).toEqual(["cat-a", "cat-b", "cat-c", "cat-d"]);
  });

  it("devuelve la ventana pedida y el total de todo el filtro", async () => {
    const repository = await repositoryWith([
      new Category("cat-1", "Celúlares"),
      new Category("cat-2", "Celular barato"),
      new Category("cat-3", "CELULARES usados"),
      new Category("cat-4", "Carnes"),
    ]);

    const page = await repository.search({ text: "celu", offset: 1, limit: 1 });

    expect(idsOf(page)).toEqual(["cat-1"]);
    expect(page.total).toBe(3);
  });

  it("devuelve la página vacía y el total cuando el offset se pasa del final", async () => {
    const repository = await repositoryWith([
      new Category("cat-1", "Carnes"),
      new Category("cat-2", "Bebidas"),
    ]);

    const page = await repository.search({ offset: 10, limit: 5 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(2);
  });
});
