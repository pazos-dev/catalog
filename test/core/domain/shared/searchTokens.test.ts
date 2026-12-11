import { describe, expect, it } from "vitest";

import {
  MAX_SEARCH_TOKENS,
  matchScoreOf,
  ordersByMatchScore,
  searchTokens,
} from "../../../../src/core/domain/shared/searchTokens.js";

describe("searchTokens", () => {
  it("pliega el texto y lo parte por espacios", () => {
    expect(searchTokens("Dis A15")).toEqual(["dis", "a15"]);
    expect(searchTokens("TAMAÑO")).toEqual(["tamano"]);
  });

  it("descarta los vacíos y los repetidos conservando el orden del texto", () => {
    expect(searchTokens("  dis   a15  dis ")).toEqual(["dis", "a15"]);
    // La deduplicación es sobre el token plegado, no sobre el texto escrito.
    expect(searchTokens("DIS dis Dis a15")).toEqual(["dis", "a15"]);
  });

  it("no hay tokens con un texto vacío o en blanco", () => {
    expect(searchTokens("")).toEqual([]);
    expect(searchTokens("   ")).toEqual([]);
    expect(searchTokens(undefined)).toEqual([]);
  });

  it("conserva sólo los primeros ocho tokens y ignora el resto", () => {
    const tokens = searchTokens("t1 t2 t3 t4 t5 t6 t7 t8 t9 t10");

    expect(MAX_SEARCH_TOKENS).toBe(8);
    expect(tokens).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
  });
});

describe("ordersByMatchScore", () => {
  it("ordena por coincidencias sólo con dos o más tokens (S3, enmendada)", () => {
    expect(ordersByMatchScore([])).toBe(false);
    expect(ordersByMatchScore(["dis"])).toBe(false);
    expect(ordersByMatchScore(["dis", "a15"])).toBe(true);
    expect(ordersByMatchScore(["dis", "a15", "funda"])).toBe(true);
  });
});

describe("matchScoreOf", () => {
  it("cuenta los tokens que aparecen como substring del nombre plegado", () => {
    expect(matchScoreOf("disco a15", ["dis", "a15", "funda"])).toBe(2);
    expect(matchScoreOf("disco a15", ["dis"])).toBe(1);
    expect(matchScoreOf("disco a15", ["funda"])).toBe(0);
  });

  it("vale cero sin tokens", () => {
    expect(matchScoreOf("disco a15", [])).toBe(0);
  });
});
