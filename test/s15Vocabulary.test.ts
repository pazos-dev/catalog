import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as catalog from "../src/index.js";
import * as inMemory from "../src/infrastructure/index.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// El vocabulario anterior se arma por partes para que este archivo no se
// delate a sí mismo al recorrer el árbol.
const legacy = new RegExp(["pro", "duct"].join(""), "i");
const legacyName = new RegExp(["Pro", "duct"].join(""));

const filesUnder = (path: string): string[] =>
  readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const full = join(path, entry.name);

    return entry.isDirectory() ? filesUnder(full) : [full];
  });

// Los tres directorios que el rename borró, armados igual que el vocabulario.
const legacyPath = legacy.source;

const self = fileURLToPath(import.meta.url);

describe("S15: vocabulario Article sin alias", () => {
  it("no deja el vocabulario anterior en src, test, README ni docs", () => {
    const files = [
      ...filesUnder(join(root, "src")),
      ...filesUnder(join(root, "test")),
      ...filesUnder(join(root, "docs")),
      join(root, "README.md"),
    ].filter((file) => file !== self);

    for (const file of files) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(legacy);
      expect(file, file).not.toMatch(legacy);
    }

    expect(existsSync(join(root, "src/core/domain", legacyPath))).toBe(false);
    expect(existsSync(join(root, "src/core/application", legacyPath))).toBe(
      false,
    );
    expect(existsSync(join(root, "test/core/domain", legacyPath))).toBe(false);
  });

  it("publica el vocabulario Article por catalog y catalog/in-memory", () => {
    expect(
      Object.keys(catalog).filter((name) => legacyName.test(name)),
    ).toEqual([]);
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
