import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { describe, expect, it } from "vitest";

import { catalogDomains, scriptsOf } from "../../src/postgres/schemas/index.js";
import { generatedScripts } from "../../src/postgres/schemas/sql.generated.js";

const run = promisify(execFile);

/** La raíz del repositorio: de `test/postgres/` se suben dos niveles. */
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/** Todos los scripts del catálogo, en el orden en que los aplica `createSchema`. */
const everyScript = catalogDomains.flatMap((domain) => scriptsOf(domain));

describe("DDL generado desde los .sql de cada dominio", () => {
  it("cubre los cuatro dominios y ninguno queda vacío", () => {
    expect(Object.keys(generatedScripts)).toEqual([
      "attributes",
      "categories",
      "articles",
      "compatibilities",
    ]);

    for (const domain of catalogDomains) {
      const scripts = scriptsOf(domain);

      expect(scripts.length).toBeGreaterThan(0);

      for (const script of scripts) {
        expect(script.trim()).not.toBe("");
      }
    }
  });

  it("no publica triggers ni vistas: sólo tablas, índices y claves foráneas", () => {
    // S4: la estructura queda lista, pero nada nuevo se crea en la base.
    for (const script of everyScript) {
      expect(script).not.toMatch(
        /create\s+(or\s+replace\s+)?(trigger|view|function)\b/i,
      );
    }
  });

  it("está al día con los .sql", async () => {
    // Si alguien edita un `.sql` y no regenera, la base quedaría con el DDL viejo.
    const { stdout } = await run(
      "node",
      ["scripts/generate-sql.mjs", "--check"],
      {
        cwd: repoRoot,
        timeout: 30_000,
      },
    );

    expect(stdout).toMatch(/al día/);
  });
});
