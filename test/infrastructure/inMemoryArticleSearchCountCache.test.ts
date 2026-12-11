import { describe, expect, it } from "vitest";

import InMemoryArticleSearchCountCache from "../../src/infrastructure/inMemoryArticleSearchCountCache.js";

/** Un reloj que el test mueve a mano: el TTL se mide en milisegundos (S8). */
const clockOf = (): { now: () => number; advance: (ms: number) => void } => {
  let now = 1_000;

  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

describe("InMemoryArticleSearchCountCache", () => {
  it("no tiene entrada para una clave que nunca se guardó", () => {
    const cache = new InMemoryArticleSearchCountCache();

    expect(cache.read("a15")).toBeNull();
  });

  it("guarda y devuelve el valor", () => {
    const cache = new InMemoryArticleSearchCountCache();

    cache.write("a15", { total: 3, catalogTotal: 4 }, 60);

    expect(cache.read("a15")).toEqual({ total: 3, catalogTotal: 4 });
  });

  it("deja de valer cuando el TTL se cumplió", () => {
    const clock = clockOf();
    const cache = new InMemoryArticleSearchCountCache(clock.now);

    cache.write("a15", { total: 3, catalogTotal: 4 }, 60);
    clock.advance(59_999);
    const alive = cache.read("a15");
    clock.advance(1);

    expect(alive).toEqual({ total: 3, catalogTotal: 4 });
    expect(cache.read("a15")).toBeNull();
  });

  it("un TTL de cero no llega a servir", () => {
    const cache = new InMemoryArticleSearchCountCache(() => 1_000);

    cache.write("a15", { total: 3, catalogTotal: 4 }, 0);

    expect(cache.read("a15")).toBeNull();
  });

  it("cada clave tiene su propia entrada", () => {
    const cache = new InMemoryArticleSearchCountCache();

    cache.write("a15", { total: 3, catalogTotal: 4 }, 60);
    cache.write("dis", { total: 1, catalogTotal: 4 }, 60);

    expect(cache.read("a15")).toEqual({ total: 3, catalogTotal: 4 });
    expect(cache.read("dis")).toEqual({ total: 1, catalogTotal: 4 });
    expect(cache.read("funda")).toBeNull();
  });

  it("volver a escribir refresca el TTL", () => {
    const clock = clockOf();
    const cache = new InMemoryArticleSearchCountCache(clock.now);

    cache.write("dis", { total: 1, catalogTotal: 4 }, 60);
    clock.advance(50_000);
    cache.write("dis", { total: 2, catalogTotal: 5 }, 60);
    clock.advance(50_000);

    expect(cache.read("dis")).toEqual({ total: 2, catalogTotal: 5 });
  });
});
