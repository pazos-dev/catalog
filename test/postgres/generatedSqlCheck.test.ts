import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);

/** La raíz del repositorio: de `test/postgres/` se suben dos niveles. */
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/** Lo que el generador necesita para correr: el script y los `.sql` de los dominios. */
const SOURCES = [
  "scripts/generate-sql.mjs",
  "src/postgres/schemas/attributes/tables.sql",
  "src/postgres/schemas/categories/tables.sql",
  "src/postgres/schemas/categories/indexes.sql",
  "src/postgres/schemas/articles/tables.sql",
  "src/postgres/schemas/articles/indexes.sql",
  "src/postgres/schemas/compatibilities/tables.sql",
  "src/postgres/schemas/compatibilities/indexes.sql",
];

/**
 * El generador en modo `--check` (S9), corrido sobre una copia del DDL.
 *
 * La copia vive en el temporal: la prueba edita un `.sql` a propósito y no puede tocar
 * el repositorio. El generador resuelve el repositorio desde su propio archivo, así que
 * respetando la misma disposición de carpetas corre igual en la copia.
 */
describe("DDL generado: la vigencia se comprueba, no se supone", () => {
  let sandbox: string;

  beforeAll(async () => {
    sandbox = await mkdtemp(join(tmpdir(), "catalog-ddl-"));

    for (const file of SOURCES) {
      const target = join(sandbox, file);
      await cp(join(repoRoot, file), target, { recursive: true });
    }

    // El `.ts` generado que corresponde a esa copia: sale del repositorio, que está al
    // día, así que sirve de punto de partida.
    await cp(
      join(repoRoot, "src/postgres/schemas/sql.generated.ts"),
      join(sandbox, "src/postgres/schemas/sql.generated.ts"),
    );
  });

  afterAll(async () => {
    await rm(sandbox, { recursive: true, force: true });
  });

  /** Corre el generador en la copia, con el resultado crudo de `execFile`. */
  const check = async (): Promise<{ code: number; stderr: string }> => {
    try {
      const { stdout } = await run(
        "node",
        ["scripts/generate-sql.mjs", "--check"],
        { cwd: sandbox, timeout: 30_000 },
      );

      return { code: 0, stderr: stdout };
    } catch (error) {
      const failed = error as { code?: number; stderr?: string };

      return { code: failed.code ?? 1, stderr: failed.stderr ?? "" };
    }
  };

  it("pasa cuando el .ts corresponde a los .sql", async () => {
    expect(await check()).toEqual({ code: 0, stderr: "DDL generado al día\n" });
  });

  it("falla cuando un .sql cambió y nadie regeneró", async () => {
    const tables = join(sandbox, "src/postgres/schemas/attributes/tables.sql");
    const original = await readFile(tables, "utf8");

    await writeFile(
      tables,
      `${original}\ncreate index attributes_probe on attributes (name);\n`,
    );

    const result = await check();

    expect(result.code).toBe(1);
    expect(result.stderr).toMatch(/DDL generado desactualizado/);

    await writeFile(tables, original);
  });
});
