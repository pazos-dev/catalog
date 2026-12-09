import { describe, expect, it } from "vitest";

import {
  CompatibilityAlreadyExistsError,
  CompatibilityNotFoundError,
} from "../../src/core/application/compatibility/compatibilityErrors.js";
import Compatibility, {
  type CompatibilityEffect,
  type CompatibilityValue,
} from "../../src/core/domain/compatibility/compatibility.js";
import InMemoryCompatibilityRepository from "../../src/infrastructure/inMemoryCompatibilityRepository.js";

/** Un par del objetivo o del equipo: los casos hablan de atributo y valor. */
const pair = (attributeId: string, value: string): CompatibilityValue => ({
  attributeId,
  value,
});

/** Un enunciado listo para guardar, con id propio para no chocar entre casos. */
const statement = (
  id: string,
  effect: CompatibilityEffect,
  target: readonly CompatibilityValue[],
  articleId = "art-1",
): Compatibility => new Compatibility({ id, articleId, effect, target });

/** Guarda los enunciados dados y devuelve el adaptador real ya cargado. */
const repositoryWith = async (
  statements: readonly Compatibility[],
): Promise<InMemoryCompatibilityRepository> => {
  const repository = new InMemoryCompatibilityRepository();

  for (const each of statements) {
    await repository.insert(each);
  }

  return repository;
};

/** Los ids que devuelve una lectura, en orden: el adaptador ordena por id. */
const idsOf = (statements: readonly Compatibility[]): readonly string[] =>
  statements.map((statement) => statement.id);

/** Captura el rechazo: los casos distinguen el código del error, no el mensaje. */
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

describe("InMemoryCompatibilityRepository", () => {
  it("guarda y encuentra un enunciado por id", async () => {
    const repository = new InMemoryCompatibilityRepository();
    const declared = statement("com-1", "include", [
      pair("at-marca", "Samsung"),
    ]);

    await repository.insert(declared);

    expect(await repository.findById("com-1")).toBe(declared);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(
      await new InMemoryCompatibilityRepository().findById("com-1"),
    ).toBeNull();
  });

  it("devuelve los enunciados del artículo, sin los de otro", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [], "art-1"),
      statement("com-2", "exclude", [], "art-2"),
      // Efecto distinto del de com-1: el mismo artículo no puede repetir el mismo
      // hecho, y el duplicado tiene su propio caso.
      statement("com-3", "exclude", [], "art-1"),
    ]);

    expect(idsOf(await repository.findByArticleId("art-1"))).toEqual([
      "com-1",
      "com-3",
    ]);
    expect(await repository.findByArticleId("art-9")).toEqual([]);
  });

  it("rechaza el mismo enunciado guardado dos veces", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [pair("at-marca", "Samsung")]),
    ]);
    const repeated = statement("com-2", "include", [
      pair("at-marca", " samsung "),
    ]);

    const error = await rejectionOf(() => repository.insert(repeated));

    expect(error).toBeInstanceOf(CompatibilityAlreadyExistsError);
    expect((error as CompatibilityAlreadyExistsError).code).toBe(
      "COMPATIBILITY_ALREADY_EXISTS",
    );
  });

  it("el duplicado no deja el enunciado guardado ni el índice tocado", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", []),
    ]);
    const repeated = statement("com-2", "include", []);

    await rejectionOf(() => repository.insert(repeated));

    expect(await repository.findById("com-2")).toBeNull();
    expect(idsOf(await repository.findByArticleId("art-1"))).toEqual(["com-1"]);
  });

  it("encuentra el objetivo que coincide con todos sus pares", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
      statement("com-2", "include", [pair("at-marca", "Samsung")]),
      statement("com-3", "include", [pair("at-marca", "Xiaomi")]),
    ]);

    const matches = await repository.findMatching([
      pair("at-marca", "Samsung"),
      pair("at-modelo", "A02"),
    ]);

    expect(idsOf(matches)).toEqual(["com-1", "com-2"]);
  });

  it("no encuentra el objetivo al que le falta un par del equipo", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
    ]);

    expect(
      await repository.findMatching([pair("at-marca", "Samsung")]),
    ).toEqual([]);
  });

  it("el objetivo vacío coincide con cualquier equipo, incluso sin datos", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", []),
    ]);

    expect(idsOf(await repository.findMatching([]))).toEqual(["com-1"]);
    expect(
      idsOf(await repository.findMatching([pair("at-marca", "Samsung")])),
    ).toEqual(["com-1"]);
  });

  it("compara plegado al buscar coincidencias", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [pair("at-marca", "Samsúng")]),
    ]);

    expect(
      idsOf(await repository.findMatching([pair("at-marca", " SAMSUNG ")])),
    ).toEqual(["com-1"]);
  });

  it("quita el enunciado y sus índices", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [pair("at-marca", "Samsung")]),
    ]);

    await repository.remove("com-1");

    expect(await repository.findById("com-1")).toBeNull();
    expect(await repository.findByArticleId("art-1")).toEqual([]);
    expect(
      await repository.findMatching([pair("at-marca", "Samsung")]),
    ).toEqual([]);
  });

  it("rechaza quitar un enunciado que no existe", async () => {
    const repository = new InMemoryCompatibilityRepository();

    const error = await rejectionOf(() => repository.remove("com-9"));

    expect(error).toBeInstanceOf(CompatibilityNotFoundError);
  });

  it("permite volver a declarar lo que se quitó", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [pair("at-marca", "Samsung")]),
    ]);
    await repository.remove("com-1");

    await repository.insert(
      statement("com-2", "include", [pair("at-marca", "Samsung")]),
    );

    expect(await repository.findById("com-2")).not.toBeNull();
  });

  it("quita todos los enunciados del artículo sin tocar los de otro", async () => {
    const repository = await repositoryWith([
      statement("com-1", "include", [pair("at-marca", "Samsung")], "art-1"),
      statement("com-2", "exclude", [], "art-1"),
      statement("com-3", "include", [], "art-2"),
    ]);

    await repository.removeByArticleId("art-1");

    expect(await repository.findByArticleId("art-1")).toEqual([]);
    expect(idsOf(await repository.findByArticleId("art-2"))).toEqual(["com-3"]);
    // El objetivo vacío de com-3 coincide con cualquier equipo (S4); el par de com-1
    // ya no está en el índice, así que no vuelve a aparecer.
    expect(
      idsOf(await repository.findMatching([pair("at-marca", "Samsung")])),
    ).toEqual(["com-3"]);
  });

  it("no falla al quitar los enunciados de un artículo que no declaró", async () => {
    const repository = new InMemoryCompatibilityRepository();

    await expect(
      repository.removeByArticleId("art-9"),
    ).resolves.toBeUndefined();
  });
});
