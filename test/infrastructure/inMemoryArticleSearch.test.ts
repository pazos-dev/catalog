import { describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import type { ArticlePage } from "../../src/core/domain/article/articleQuery.js";
import Category from "../../src/core/domain/category/category.js";
import InMemoryArticleRepository from "../../src/infrastructure/inMemoryArticleRepository.js";

/** La categoría de los artículos de prueba: acá no se usan sus atributos. */
const celulares = new Category("cat-cel", "Celulares", []);

/** Un artículo válido: la búsqueda sólo lee el nombre y el id. */
const articleOf = (id: string, name: string): Article =>
  new Article({
    id,
    name,
    category: celulares,
    attributes: [],
    values: [],
    variants: [{ id: `v-${id}`, name, sku: `SKU-${id}`, attributes: [] }],
  });

/** Guarda los artículos dados y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  seeds: readonly (readonly [string, string])[],
): Promise<InMemoryArticleRepository> => {
  const repository = new InMemoryArticleRepository();

  for (const [id, name] of seeds) {
    await repository.insert(articleOf(id, name));
  }

  return repository;
};

/** Los ids de una página, en el orden en que salieron. */
const idsOf = (page: ArticlePage): readonly string[] =>
  page.items.map((article) => article.id);

/**
 * Lo que el adaptador en memoria decide por su cuenta.
 *
 * Las reglas de la búsqueda —tokens, orden, cursor y conteos— son del motor y las
 * verifica una sola vez la suite de paridad contra PostgreSQL (S10). Acá queda lo
 * que sólo se puede ver llamando al puerto de frente o mirando cómo guarda las filas.
 */
describe("InMemoryArticleRepository: decisiones del adaptador", () => {
  const seeds = [
    ["p-1", "Disco A15"],
    ["p-2", "Disco A02"],
    ["p-3", "Funda A15"],
  ] as const;

  it("cuenta por omisión: el puerto devuelve los dos conteos cuando el filtro no los pide", async () => {
    const repository = await repositoryWith(seeds);

    const page = await repository.search({ offset: 0, limit: 2 });

    // El total es el de las coincidencias, no el de la ventana entregada.
    expect(page.total).toBe(3);
    expect(page.catalogTotal).toBe(3);
    expect(page.items).toHaveLength(2);
  });

  it("ordena una copia: buscar no cambia el orden guardado", async () => {
    const repository = await repositoryWith([
      ["p-1", "Funda A15"],
      ["p-2", "Disco A15"],
      ["p-3", "Cable"],
    ]);

    const byMatches = await repository.search({
      text: "dis a15",
      offset: 0,
      limit: 20,
    });

    // "Disco A15" coincide con los dos tokens; "Funda A15" con uno.
    expect(idsOf(byMatches)).toEqual(["p-2", "p-1"]);

    // La búsqueda con tokens ordenó por coincidencias; la guardada sigue siendo el
    // alta, así que la próxima sin tokens vuelve al orden del nombre.
    const byName = await repository.search({ offset: 0, limit: 20 });

    expect(idsOf(byName)).toEqual(["p-3", "p-2", "p-1"]);
  });
});
