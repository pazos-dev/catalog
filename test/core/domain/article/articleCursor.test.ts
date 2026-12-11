import { describe, expect, it } from "vitest";

import {
  decodeArticleCursor,
  encodeArticleCursor,
} from "../../../../src/core/domain/article/articleCursor.js";

/** Un cursor envuelto tal como lo emitiría el motor, para probar el rechazo. */
const encoded = (payload: unknown): string =>
  encodeURIComponent(JSON.stringify(payload));

describe("articleCursor", () => {
  it("devuelve la misma posición que se codificó", () => {
    const position = {
      matchScore: 2,
      nameFolded: 'pantalla a15 6.1"',
      id: "p-8",
    };

    expect(decodeArticleCursor(encodeArticleCursor(position))).toEqual(
      position,
    );
  });

  it("conserva el score nulo de una búsqueda sin coincidencias", () => {
    const position = { matchScore: null, nameFolded: "disco a15", id: "p-1" };

    expect(decodeArticleCursor(encodeArticleCursor(position))).toEqual({
      matchScore: null,
      nameFolded: "disco a15",
      id: "p-1",
    });
  });

  it("devuelve null cuando el string no envuelve una posición", () => {
    // Ni un texto cualquiera ni un JSON válido con otra forma son un cursor.
    expect(decodeArticleCursor("no-es-un-cursor")).toBeNull();
    expect(decodeArticleCursor("")).toBeNull();
    expect(decodeArticleCursor(encoded(null))).toBeNull();
    expect(decodeArticleCursor(encoded([null, "disco a15"]))).toBeNull();
    expect(
      decodeArticleCursor(encoded([null, "disco a15", "p-1", "x"])),
    ).toBeNull();
    expect(decodeArticleCursor(encoded([1.5, "disco a15", "p-1"]))).toBeNull();
    expect(decodeArticleCursor(encoded(["2", "disco a15", "p-1"]))).toBeNull();
    expect(decodeArticleCursor(encoded([null, 1, "p-1"]))).toBeNull();
  });
});
