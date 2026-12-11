import { describe, expect, it } from "vitest";

import Compatibility, {
  type CompatibilityData,
  type CompatibilityValue,
} from "../../../../src/core/domain/compatibility/compatibility.js";
import { InvalidCompatibilityError } from "../../../../src/core/domain/compatibility/compatibilityErrors.js";

/** Un enunciado válido que cada caso ajusta: lo que no cambia no se repite. */
const statement = (overrides: Partial<CompatibilityData> = {}): Compatibility =>
  new Compatibility({
    id: "com-1",
    articleId: "art-1",
    effect: "include",
    target: [{ attributeId: "at-marca", value: "Samsung" }],
    ...overrides,
  });

/** Un par del objetivo: los casos hablan de atributo y valor, no de posiciones. */
const pair = (attributeId: string, value: string): CompatibilityValue => ({
  attributeId,
  value,
});

/** Captura el rechazo: los casos distinguen el código del error, no el mensaje. */
const rejectionOf = (build: () => unknown): InvalidCompatibilityError => {
  try {
    build();
  } catch (error) {
    if (error instanceof InvalidCompatibilityError) {
      return error;
    }

    throw error;
  }

  throw new Error("se esperaba un rechazo del dominio");
};

describe("Compatibility", () => {
  it("guarda el artículo, el efecto y el objetivo declarados", () => {
    const built = statement();

    expect(built.id).toBe("com-1");
    expect(built.articleId).toBe("art-1");
    expect(built.effect).toBe("include");
    expect(built.target).toEqual([pair("at-marca", "Samsung")]);
  });

  it("acepta un objetivo vacío: significa todos", () => {
    expect(statement({ target: [] }).specificity).toBe(0);
  });

  it("cuenta la especificidad como la cantidad de pares", () => {
    const built = statement({
      target: [pair("at-marca", "Samsung"), pair("at-modelo", "A02")],
    });

    expect(built.specificity).toBe(2);
  });

  it("congela el objetivo y copia cada par", () => {
    // Local mutable a propósito: prueba que el enunciado copió antes de congelar.
    const target = [{ attributeId: "at-marca", value: "Samsung" }];
    const built = statement({ target });

    target[0]!.value = "Xiaomi";

    expect(built.target[0]?.value).toBe("Samsung");
    expect(Object.isFrozen(built.target)).toBe(true);
    expect(Object.isFrozen(built.target[0])).toBe(true);
  });

  it("rechaza un valor que queda vacío", () => {
    const error = rejectionOf(() =>
      statement({ target: [pair("at-marca", "   ")] }),
    );

    expect(error.code).toBe("COMPATIBILITY_INVALID");
  });

  it("rechaza el mismo atributo dos veces en el objetivo", () => {
    const error = rejectionOf(() =>
      statement({
        target: [pair("at-marca", "Samsung"), pair("at-marca", "Xiaomi")],
      }),
    );

    expect(error.code).toBe("COMPATIBILITY_INVALID");
  });

  it("rechaza un efecto que no es incluir ni excluir", () => {
    const error = rejectionOf(() =>
      statement({ effect: "quizas" as CompatibilityData["effect"] }),
    );

    expect(error.code).toBe("COMPATIBILITY_INVALID");
  });

  it("rechaza un id vacío", () => {
    expect(rejectionOf(() => statement({ id: "  " })).code).toBe(
      "COMPATIBILITY_INVALID",
    );
  });

  it("rechaza un artículo sin id", () => {
    expect(rejectionOf(() => statement({ articleId: "" })).code).toBe(
      "COMPATIBILITY_INVALID",
    );
  });

  it("rechaza un par sin id de atributo", () => {
    const error = rejectionOf(() =>
      statement({ target: [{ attributeId: "", value: "Samsung" }] }),
    );

    expect(error.code).toBe("COMPATIBILITY_INVALID");
  });
});
