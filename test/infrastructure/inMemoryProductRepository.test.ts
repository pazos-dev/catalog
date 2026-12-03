import { describe, expect, it } from "vitest";

import Category from "../../src/core/domain/category/category.js";
import Product from "../../src/core/domain/product/product.js";
import InMemoryProductRepository from "../../src/infrastructure/inMemoryProductRepository.js";

/** La categoría de los productos de prueba: declara atributos, no los usa acá. */
const celulares = new Category("cat-cel", "Celulares", ["a-marca", "a-color"]);

/** Un producto válido: la consulta solo lee nombres, ids y categoría. */
const productOf = (id: string, name: string): Product =>
  new Product(id, name, celulares, [
    { attributeId: "a-marca", value: "Apple" },
    { attributeId: "a-color", value: "Negro" },
  ]);

/** Guarda los productos dados y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  products: readonly Product[],
): Promise<InMemoryProductRepository> => {
  const repository = new InMemoryProductRepository();

  for (const product of products) {
    await repository.save(product);
  }

  return repository;
};

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (
  page: Awaited<ReturnType<InMemoryProductRepository["search"]>>,
): readonly string[] => page.items.map((product) => product.id);

describe("InMemoryProductRepository", () => {
  it("guarda y encuentra un producto por id", async () => {
    const repository = new InMemoryProductRepository();
    const product = productOf("p-1", "iPhone 14");

    await repository.save(product);

    expect(await repository.findById("p-1")).toBe(product);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await new InMemoryProductRepository().findById("p-1")).toBeNull();
  });

  it("reemplaza el producto que ya tenía ese id", async () => {
    const repository = new InMemoryProductRepository();
    await repository.save(productOf("p-1", "iPhone 14"));

    const updated = productOf("p-1", "iPhone 15");
    await repository.save(updated);

    expect(await repository.findById("p-1")).toBe(updated);
  });

  it("deja de encontrar el producto eliminado", async () => {
    const repository = new InMemoryProductRepository();
    await repository.save(productOf("p-1", "iPhone 14"));

    await repository.remove("p-1");

    expect(await repository.findById("p-1")).toBeNull();
  });

  it("no falla al eliminar un producto que no tiene", async () => {
    const repository = new InMemoryProductRepository();

    await expect(repository.remove("p-9")).resolves.toBeUndefined();
    expect(await repository.findById("p-9")).toBeNull();
  });

  it("filtra por nombre sin mirar mayúsculas ni acentos", async () => {
    const repository = await repositoryWith([
      productOf("p-1", "Celúlares"),
      productOf("p-2", "Carnes"),
      productOf("p-3", "CELULARES baratos"),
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
      productOf("p-b", "ÁRBOL"),
      productOf("p-a", "arbol"),
      productOf("p-c", "Banana"),
      productOf("p-d", "Zeta"),
    ]);

    const page = await repository.search({ offset: 0, limit: 20 });

    expect(idsOf(page)).toEqual(["p-a", "p-b", "p-c", "p-d"]);
  });

  it("devuelve la ventana pedida y el total de todo el filtro", async () => {
    const repository = await repositoryWith([
      productOf("p-1", "Celúlares"),
      productOf("p-2", "Celular barato"),
      productOf("p-3", "CELULARES usados"),
      productOf("p-4", "Carnes"),
    ]);

    const page = await repository.search({ text: "celu", offset: 1, limit: 1 });

    expect(idsOf(page)).toEqual(["p-1"]);
    expect(page.total).toBe(3);
  });

  it("cuenta el catálogo completo aparte del total del filtro", async () => {
    const repository = await repositoryWith([
      productOf("p-1", "Celulares"),
      productOf("p-2", "Carnes"),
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
      productOf("p-1", "Celulares"),
      productOf("p-2", "Carnes"),
      productOf("p-3", "CELULARES baratos"),
      productOf("p-4", "Zapatos"),
    ]);

    const page = await repository.search({ text: "celu", offset: 2, limit: 1 });

    expect(idsOf(page)).toEqual([]);
    expect(page.total).toBe(2);
    expect(page.catalogTotal).toBe(4);
  });

  it("cuenta el catálogo completo y sigue los altos y las bajas", async () => {
    const repository = await repositoryWith([
      productOf("p-1", "Celulares"),
      productOf("p-2", "Carnes"),
    ]);

    await repository.remove("p-2");
    const afterRemove = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(afterRemove.total).toBe(1);
    expect(afterRemove.catalogTotal).toBe(1);

    await repository.save(productOf("p-3", "Zapatos"));
    const afterSave = await repository.search({
      text: "celu",
      offset: 0,
      limit: 20,
    });

    expect(afterSave.total).toBe(1);
    expect(afterSave.catalogTotal).toBe(2);
  });

  it("informa catalogTotal cero con el almacén vacío", async () => {
    const page = await new InMemoryProductRepository().search({
      offset: 0,
      limit: 20,
    });

    expect(page.total).toBe(0);
    expect(page.catalogTotal).toBe(0);
  });

  it("devuelve la página vacía y el total cuando el offset se pasa del final", async () => {
    const repository = await repositoryWith([
      productOf("p-1", "Carnes"),
      productOf("p-2", "Bebidas"),
    ]);

    const page = await repository.search({ offset: 10, limit: 5 });

    expect(page.items).toEqual([]);
    expect(page.total).toBe(2);
  });
});
