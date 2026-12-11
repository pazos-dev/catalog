import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** `package.json` tal cual se publica: la prueba juzga el archivo real. */
const manifest = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
) as {
  exports: Record<string, Record<string, string>>;
  files: readonly string[];
  scripts: Record<string, string>;
};

/** Traduce una ruta publicada (`./dist/x.js`) a su fuente (`src/x.ts`). */
const sourceOf = (target: string): string =>
  target
    .replace(/^\.\/dist\//, "src/")
    .replace(/\.d\.ts$/, ".ts")
    .replace(/\.[cm]?js$/, ".ts");

describe("package.json", () => {
  it("cada destino de exports apunta a una fuente que existe", () => {
    for (const [subpath, target] of Object.entries(manifest.exports)) {
      for (const [condition, file] of Object.entries(target)) {
        expect(
          existsSync(resolve(root, sourceOf(file))),
          `${subpath} (${condition}) → ${file}`,
        ).toBe(true);
      }
    }
  });

  it("publica solo los puntos de entrada que existen", () => {
    expect(Object.keys(manifest.exports)).toEqual([
      ".",
      "./in-memory",
      "./postgres",
    ]);
  });

  it("publica la carpeta que compila el build", () => {
    expect(manifest.files).toEqual(["dist"]);
  });

  it("cada script que ejecuta dist tiene su fuente", () => {
    for (const [name, command] of Object.entries(manifest.scripts)) {
      for (const match of command.matchAll(/dist\/([\w./-]+)\.js/g)) {
        const source = sourceOf(`./dist/${match[1]}.js`);

        expect(
          existsSync(resolve(root, source)),
          `${name} ejecuta dist/${match[1]}.js y falta ${source}`,
        ).toBe(true);
      }
    }
  });
});
