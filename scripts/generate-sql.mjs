#!/usr/bin/env node
/**
 * Genera `src/postgres/schemas/sql.generated.ts` desde los `.sql` de cada dominio.
 *
 * El fuente es el `.sql`: se edita ahí y se corre `pnpm generate:sql`. El paquete
 * publica sólo JavaScript, así que el DDL viaja compilado y `dist/` no necesita los
 * `.sql` (S3). `--check` compara sin escribir y falla si el `.ts` quedó viejo, que es
 * lo que corre la suite (S9).
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMAS = join(ROOT, "src", "postgres", "schemas");
const OUTPUT = join(SCHEMAS, "sql.generated.ts");

/** Los dominios del catálogo, en el orden en que se crean sus esquemas. */
const DOMAINS = ["attributes", "categories", "articles", "compatibilities"];

/** Las partes de un dominio, en el orden en que se aplican. */
const PARTS = ["tables", "indexes", "triggers", "views"];

const HEADER = `/**
 * DDL del catálogo por dominio, generado desde los \`.sql\` de \`src/postgres/schemas\`.
 *
 * No se edita a mano: \`pnpm generate:sql\` lo reescribe desde los archivos fuente, y
 * \`test/postgres/generatedSql.test.ts\` falla si quedó viejo.
 */

export const generatedScripts = `;

/** El texto de un script como literal de plantilla, sin cerrarlo ni interpolarlo. */
const literal = (text) =>
  `\`${text.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${")}\``;

/** Los scripts de un dominio, en el orden de `PARTS`, leyendo sólo los que existen. */
const scriptsOf = async (domain) => {
  const folder = join(SCHEMAS, domain);
  const entries = await readdir(folder).catch(() => {
    throw new Error(`falta la carpeta del dominio "${domain}": ${folder}`);
  });

  const scripts = [];

  for (const part of PARTS) {
    const file = `${part}.sql`;

    if (!entries.includes(file)) {
      continue;
    }

    scripts.push(literal(await readFile(join(folder, file), "utf8")));
  }

  if (scripts.length === 0) {
    throw new Error(
      `el dominio "${domain}" no tiene DDL: se esperaba alguno de ${PARTS.map((part) => `${part}.sql`).join(", ")}`,
    );
  }

  return scripts;
};

const render = async () => {
  const blocks = [];

  for (const domain of DOMAINS) {
    const scripts = await scriptsOf(domain);
    blocks.push(
      `  ${domain}: [\n${scripts.map((script) => `    ${script},`).join("\n")}\n  ],`,
    );
  }

  return `${HEADER}{\n${blocks.join("\n")}\n} as const;\n`;
};

const main = async () => {
  const rendered = await render();
  const current = await readFile(OUTPUT, "utf8").catch(() => null);
  const check = process.argv.includes("--check");

  if (current === rendered) {
    console.log("DDL generado al día");
    return;
  }

  if (check) {
    console.error("DDL generado desactualizado: corré `pnpm generate:sql`");
    process.exitCode = 1;
    return;
  }

  await writeFile(OUTPUT, rendered);
  console.log(`DDL generado: ${OUTPUT}`);
};

await main();
