import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Compatibility, {
  type CompatibilityEffect,
  type CompatibilityValue,
} from "../../src/core/domain/compatibility/compatibility.js";
import Postgres from "../../src/postgres/postgres.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";
import racingPool from "./racingPool.js";

const marca: CompatibilityValue = { attributeId: "a-marca", value: "Samsung" };
const modelo: CompatibilityValue = { attributeId: "a-modelo", value: "S24" };

const statement = (
  id: string,
  articleId: string,
  effect: CompatibilityEffect,
  target: readonly CompatibilityValue[] = [],
): Compatibility => new Compatibility({ id, articleId, effect, target });

/** Los ids de los enunciados, en el orden en que salieron. */
const idsOf = (found: readonly Compatibility[]): readonly string[] =>
  found.map((compatibility) => compatibility.id);

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code ?? "SIN_CODIGO";
  }

  return "SIN_RECHAZO";
};

describe("PostgresCompatibilityRepository", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("compatibilities");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it("guarda un enunciado y lo encuentra con su objetivo en orden", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca, modelo]),
    );

    const found = await harness.compatibilities.findById("c-1");

    expect(found?.articleId).toBe("p-1");
    expect(found?.effect).toBe("include");
    expect(found?.target).toEqual([marca, modelo]);
    expect(found?.specificity).toBe(2);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await harness.compatibilities.findById("c-1")).toBeNull();
  });

  it("devuelve los enunciados del artículo en orden de alta", async () => {
    await harness.compatibilities.insert(statement("c-b", "p-1", "include"));
    await harness.compatibilities.insert(statement("c-a", "p-1", "exclude"));
    await harness.compatibilities.insert(statement("c-x", "p-2", "include"));

    const found = await harness.compatibilities.findByArticleId("p-1");

    expect(idsOf(found)).toEqual(["c-b", "c-a"]);
  });

  it("rechaza el mismo enunciado con el objetivo en otro orden", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca, modelo]),
    );

    expect(
      await codeOf(
        harness.compatibilities.insert(
          statement("c-2", "p-1", "include", [modelo, marca]),
        ),
      ),
    ).toBe("COMPATIBILITY_ALREADY_EXISTS");
  });

  it("rechaza el mismo enunciado con otros espacios y sin acentos", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [
        { attributeId: "a-marca", value: "Samsúng" },
      ]),
    );

    expect(
      await codeOf(
        harness.compatibilities.insert(
          statement("c-2", "p-1", "include", [
            { attributeId: "a-marca", value: "  samsung " },
          ]),
        ),
      ),
    ).toBe("COMPATIBILITY_ALREADY_EXISTS");
  });

  it("no confunde el mismo objetivo con otro efecto", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    await expect(
      harness.compatibilities.insert(
        statement("c-2", "p-1", "exclude", [marca]),
      ),
    ).resolves.toBeUndefined();
    expect(idsOf(await harness.compatibilities.findByArticleId("p-1"))).toEqual(
      ["c-1", "c-2"],
    );
  });

  it("cubre cuando están todos los pares del objetivo", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca, modelo]),
    );

    const found = await harness.compatibilities.findMatching([marca, modelo]);

    expect(idsOf(found)).toEqual(["c-1"]);
    expect(found[0]?.target).toEqual([marca, modelo]);
  });

  it("no cubre cuando falta un par del objetivo", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca, modelo]),
    );

    expect(await harness.compatibilities.findMatching([marca])).toEqual([]);
  });

  it("compara el equipo con el mismo plegado que el objetivo", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    const found = await harness.compatibilities.findMatching([
      { attributeId: "a-marca", value: " SAMSUNG " },
    ]);

    expect(idsOf(found)).toEqual(["c-1"]);
  });

  it("el objetivo vacío cubre cualquier equipo, también el vacío", async () => {
    await harness.compatibilities.insert(statement("c-1", "p-1", "include"));
    await harness.compatibilities.insert(
      statement("c-2", "p-2", "include", [marca]),
    );

    expect(idsOf(await harness.compatibilities.findMatching([marca]))).toEqual([
      "c-1",
      "c-2",
    ]);
    expect(idsOf(await harness.compatibilities.findMatching([]))).toEqual([
      "c-1",
    ]);
  });

  it("ordena las coincidencias por id", async () => {
    await harness.compatibilities.insert(statement("c-b", "p-1", "include"));
    await harness.compatibilities.insert(statement("c-a", "p-2", "include"));

    expect(idsOf(await harness.compatibilities.findMatching([]))).toEqual([
      "c-a",
      "c-b",
    ]);
  });

  it("devuelve el enunciado y su objetivo del mismo instante", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    // El enunciado se borra justo después de leer su fila: leer suelto devolvería
    // el enunciado con el objetivo vacío, que cubre cualquier equipo.
    const compatibilities = Postgres.compatibilities(
      racingPool(harness.pool, () => harness.compatibilities.remove("c-1")),
    );

    const found = await compatibilities.findById("c-1");

    expect(found?.id).toBe("c-1");
    expect(found?.target).toEqual([marca]);
  });

  it("devuelve los enunciados del artículo con su objetivo del mismo instante", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    const compatibilities = Postgres.compatibilities(
      racingPool(harness.pool, () => harness.compatibilities.remove("c-1")),
    );

    const found = await compatibilities.findByArticleId("p-1");

    expect(idsOf(found)).toEqual(["c-1"]);
    expect(found[0]?.target).toEqual([marca]);
  });

  it("devuelve las coincidencias con su objetivo del mismo instante", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    const compatibilities = Postgres.compatibilities(
      racingPool(harness.pool, () => harness.compatibilities.remove("c-1")),
    );

    const found = await compatibilities.findMatching([marca]);

    expect(idsOf(found)).toEqual(["c-1"]);
    expect(found[0]?.target).toEqual([marca]);
  });

  it("quita el enunciado con su objetivo", async () => {
    await harness.compatibilities.insert(
      statement("c-1", "p-1", "include", [marca]),
    );

    await harness.compatibilities.remove("c-1");

    expect(await harness.compatibilities.findById("c-1")).toBeNull();
    const targets = await harness.pool.query(
      "select * from compatibility_targets",
    );

    expect(targets.rowCount).toBe(0);
  });

  it("rechaza con COMPATIBILITY_NOT_FOUND al quitar uno que no está", async () => {
    expect(await codeOf(harness.compatibilities.remove("c-1"))).toBe(
      "COMPATIBILITY_NOT_FOUND",
    );
  });

  it("quita los enunciados del artículo y ninguno de otro", async () => {
    await harness.compatibilities.insert(statement("c-1", "p-1", "include"));
    await harness.compatibilities.insert(statement("c-2", "p-1", "exclude"));
    await harness.compatibilities.insert(statement("c-3", "p-2", "include"));

    await harness.compatibilities.removeByArticleId("p-1");

    expect(await harness.compatibilities.findByArticleId("p-1")).toEqual([]);
    expect(idsOf(await harness.compatibilities.findByArticleId("p-2"))).toEqual(
      ["c-3"],
    );
  });

  it("no falla al limpiar un artículo que no declaró nada", async () => {
    await expect(
      harness.compatibilities.removeByArticleId("p-1"),
    ).resolves.toBeUndefined();
  });
});
