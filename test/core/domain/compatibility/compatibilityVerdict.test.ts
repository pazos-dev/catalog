import { describe, expect, it } from "vitest";

import Compatibility, {
  type CompatibilityEffect,
  type CompatibilityValue,
} from "../../../../src/core/domain/compatibility/compatibility.js";
import Equipment from "../../../../src/core/domain/compatibility/compatibilityEquipment.js";
import { resolveVerdict } from "../../../../src/core/domain/compatibility/compatibilityVerdict.js";

/** Un par del equipo o del objetivo: los casos hablan de atributo y valor. */
const pair = (attributeId: string, value: string): CompatibilityValue => ({
  attributeId,
  value,
});

/** Un enunciado del artículo que se está juzgando. */
const statement = (
  effect: CompatibilityEffect,
  target: readonly CompatibilityValue[],
): Compatibility =>
  new Compatibility({
    id: `com-${effect}-${target.length}`,
    articleId: "art-1",
    effect,
    target,
  });

/** El veredicto del artículo que declaró esos enunciados, frente a ese equipo. */
const verdictOf = (
  statements: readonly Compatibility[],
  equipment: readonly CompatibilityValue[],
): string | null => resolveVerdict(statements, Equipment.from(equipment));

describe("resolveVerdict", () => {
  it("incluye cuando el objetivo vacío coincide con cualquier equipo", () => {
    expect(verdictOf([statement("include", [])], [])).toBe("included");
  });

  it("excluye con un objetivo vacío, que también significa todos", () => {
    expect(
      verdictOf([statement("exclude", [])], [pair("at-marca", "Samsung")]),
    ).toBe("excluded");
  });

  it("exige que coincidan todos los pares del objetivo", () => {
    const target = [pair("at-marca", "Samsung"), pair("at-modelo", "A02")];

    expect(
      verdictOf(
        [statement("include", target)],
        [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
      ),
    ).toBe("included");
  });

  it("no coincide cuando un par del objetivo falta en el equipo", () => {
    const target = [pair("at-marca", "Samsung"), pair("at-modelo", "A02")];

    expect(verdictOf([statement("include", target)], [])).toBeNull();
    expect(
      verdictOf([statement("include", target)], [pair("at-marca", "Samsung")]),
    ).toBeNull();
  });

  it("no coincide cuando el valor es de otra marca", () => {
    const target = [pair("at-marca", "Samsung"), pair("at-modelo", "A02")];

    expect(
      verdictOf(
        [statement("include", target)],
        [pair("at-marca", "Xiaomi"), pair("at-modelo", "A02")],
      ),
    ).toBeNull();
  });

  it("coincide aunque el equipo traiga pares que el objetivo no pide", () => {
    expect(
      verdictOf(
        [statement("include", [pair("at-marca", "Samsung")])],
        [pair("at-marca", "Samsung"), pair("at-color", "Negro")],
      ),
    ).toBe("included");
  });

  it("no le importa el orden de los pares", () => {
    expect(
      verdictOf(
        [
          statement("include", [
            pair("at-marca", "Samsung"),
            pair("at-modelo", "A02"),
          ]),
        ],
        [pair("at-modelo", "A02"), pair("at-marca", "Samsung")],
      ),
    ).toBe("included");
  });

  it("gana el enunciado más específico sobre uno más amplio", () => {
    const statements = [
      statement("include", [pair("at-marca", "Samsung")]),
      statement("exclude", [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
    ];

    expect(
      verdictOf(statements, [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
    ).toBe("excluded");
  });

  it("gana el más específico aunque sea un include frente a un exclude amplio", () => {
    const statements = [
      statement("exclude", [pair("at-marca", "Samsung")]),
      statement("include", [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
    ];

    expect(
      verdictOf(statements, [
        pair("at-marca", "Samsung"),
        pair("at-modelo", "A02"),
      ]),
    ).toBe("included");
  });

  it("a igual especificidad gana el exclude", () => {
    const statements = [
      statement("include", [pair("at-marca", "Samsung")]),
      statement("exclude", [pair("at-marca", "Samsung")]),
    ];

    expect(verdictOf(statements, [pair("at-marca", "Samsung")])).toBe(
      "excluded",
    );
  });

  it("no se pronuncia cuando ningún enunciado coincide", () => {
    expect(
      verdictOf(
        [statement("include", [pair("at-marca", "Samsung")])],
        [pair("at-marca", "Xiaomi")],
      ),
    ).toBeNull();
  });

  it("compara plegado: mayúsculas, acentos y espacios de los bordes", () => {
    expect(
      verdictOf(
        [statement("include", [pair("at-marca", "Samsung")])],
        [pair("at-marca", "  SAMSUNG ")],
      ),
    ).toBe("included");
    expect(
      verdictOf(
        [statement("include", [pair("at-marca", "Samsúng")])],
        [pair("at-marca", "samsung")],
      ),
    ).toBe("included");
  });
});
