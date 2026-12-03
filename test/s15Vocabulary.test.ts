import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as catalog from "../src/index.js";
import * as inMemory from "../src/infrastructure/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// El vocabulario anterior, sin las palabras que solo lo contienen: "production"
// o "productivity" no son el concepto y no deben hacer fallar la guarda.
const legacy = /product(?!ion|ivity)/i;

// Los directorios que el rename borró. Se declaran como path y no se derivan
// del patrón: un cambio en la expresión no puede dejar la comprobación mirando
// otro lado.
const LEGACY_SEGMENT = "product";

const filesUnder = (path: string): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const full = join(path, entry.name);

    return entry.isDirectory() ? filesUnder(full) : [full];
  });

/** Un directorio se recorre; un archivo suelto se devuelve; un path ausente no suma. */
const existingFiles = (path: string): string[] => {
  if (!existsSync(path)) {
    return [];
  }

  return statSync(path).isDirectory() ? filesUnder(path) : [path];
};

const self = fileURLToPath(import.meta.url);

describe("S15: vocabulario Article sin alias", () => {
  it("no deja el vocabulario anterior en src, test, README ni docs", () => {
    const files = [
      ...filesUnder(join(root, "src")),
      ...filesUnder(join(root, "test")),
      ...existingFiles(join(root, "docs")),
      ...existingFiles(join(root, "README.md")),
    ].filter((file) => file !== self);

    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(legacy);
      expect(file, file).not.toMatch(legacy);
    }

    for (const parent of [
      "src/core/domain",
      "src/core/application",
      "test/core/domain",
    ]) {
      expect(existsSync(join(root, parent, LEGACY_SEGMENT))).toBe(false);
    }
  });

  it("publica el vocabulario Article por catalog y catalog/in-memory", () => {
    expect(Object.keys(catalog).filter((name) => legacy.test(name))).toEqual(
      [],
    );
    expect(catalog.Article).toBeTypeOf("function");
    expect(catalog.ArticleCommands).toBeTypeOf("function");
    expect(catalog.ArticleQueries).toBeTypeOf("function");
    expect(catalog.InvalidArticleError).toBeTypeOf("function");
    expect(catalog.ArticleNotFoundError).toBeTypeOf("function");
    expect(catalog.ArticleAlreadyExistsError).toBeTypeOf("function");
    expect(inMemory.InMemoryArticleRepository).toBeTypeOf("function");
  });

  it("usa los códigos ARTICLE_ sin alias", () => {
    expect(new catalog.InvalidArticleError("x").code).toBe("ARTICLE_INVALID");
    expect(new catalog.ArticleNotFoundError("a").code).toBe(
      "ARTICLE_NOT_FOUND",
    );
    expect(new catalog.ArticleAlreadyExistsError("a").code).toBe(
      "ARTICLE_ALREADY_EXISTS",
    );
  });
});
