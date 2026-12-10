import { afterAll, beforeAll, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import {
  assertCatalogName,
  Catalog,
  schemaNameOf,
} from "../../src/postgres/index.js";
import {
  openHarness,
  pgConnectionString,
  type PostgresHarness,
} from "./postgresHarness.js";

/** Un sufijo propio: el catálogo de esta suite no se repite entre corridas. */
const suffix = (): string =>
  Math.random().toString(36).slice(2, 8).padEnd(6, "0");

/** Las tablas de cada dominio: ni una de más, ni una de menos (S2). */
const tablesByDomain = {
  attributes: ["attributes"],
  categories: ["categories", "category_attributes"],
  articles: [
    "articles",
    "article_values",
    "article_variants",
    "article_variant_values",
  ],
  compatibilities: ["compatibilities", "compatibility_targets"],
} as const;

describe("Esquemas por dominio", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("esquemas");
  });

  afterAll(async () => {
    await harness.close();
  });

  it("crea un esquema por dominio con el nombre base", async () => {
    const { rows } = await harness.pool.query<{ name: string }>(
      "select nspname as name from pg_namespace where nspname = any($1::text[]) order by nspname",
      [harness.schemas as string[]],
    );

    expect(rows.map((row) => row.name)).toEqual([...harness.schemas].sort());
    expect(harness.schemas).toEqual([
      schemaNameOf(harness.catalogName, "attributes"),
      schemaNameOf(harness.catalogName, "categories"),
      schemaNameOf(harness.catalogName, "articles"),
      schemaNameOf(harness.catalogName, "compatibilities"),
    ]);
  });

  it("pone cada tabla en el esquema de su dominio y en ninguno más", async () => {
    const { rows } = await harness.pool.query<{
      schema: string;
      table: string;
    }>(
      `select table_schema as schema, table_name as "table"
         from information_schema.tables
        where table_schema = any($1::text[])
        order by table_schema, table_name`,
      [harness.schemas as string[]],
    );

    const actual: Record<string, string[]> = {};

    for (const row of rows) {
      const domain = row.schema.slice(harness.catalogName.length + 1);
      actual[domain] = [...(actual[domain] ?? []), row.table].sort();
    }

    expect(actual).toEqual({
      attributes: [...tablesByDomain.attributes].sort(),
      categories: [...tablesByDomain.categories].sort(),
      articles: [...tablesByDomain.articles].sort(),
      compatibilities: [...tablesByDomain.compatibilities].sort(),
    });
  });

  it("deja las referencias entre agregados como claves foráneas entre esquemas", async () => {
    /** El tipo de borrado del vínculo, o `null` si no existe la clave foránea. */
    const deleteRuleOf = async (
      child: string,
      parent: string,
    ): Promise<string | null> => {
      const { rows } = await harness.pool.query<{ rule: string }>(
        `select confdeltype as rule
           from pg_constraint
          where contype = 'f'
            and conrelid = $1::regclass
            and confrelid = $2::regclass`,
        [child, parent],
      );

      return rows[0]?.rule ?? null;
    };

    const articles = schemaNameOf(harness.catalogName, "articles");
    const categories = schemaNameOf(harness.catalogName, "categories");
    const attributes = schemaNameOf(harness.catalogName, "attributes");

    // "a" es NO ACTION: las dos sin cascada, para que la baja que dejaría un artículo
    // que no se puede reconstruir se rechace (S5).
    expect(
      await deleteRuleOf(`${articles}.articles`, `${categories}.categories`),
    ).toBe("a");

    expect(
      await deleteRuleOf(
        `${categories}.category_attributes`,
        `${attributes}.attributes`,
      ),
    ).toBe("a");
  });

  it("lee y escribe a través de la puerta de entrada", async () => {
    const catalog = Catalog.open({
      connectionString: pgConnectionString(),
      catalogName: assertCatalogName(`catalog_test_entrada_${suffix()}`),
      poolSize: 2,
    });

    await catalog.createSchema();

    try {
      const brand = new Attribute("a-marca", "Marca");
      const size = new Attribute("a-talle", "Talle", true);
      const clothing = new Category("cat-ropa", "Ropa", ["a-marca", "a-talle"]);

      await catalog.attributes().save(brand);
      await catalog.attributes().save(size);
      await catalog.categories().save(clothing);
      await catalog.articles().insert(
        new Article({
          id: "p-1",
          name: "Remera",
          category: clothing,
          attributes: [brand, size],
          values: [{ attributeId: "a-marca", value: "Nike" }],
          variants: [
            {
              id: "v-1",
              name: "Remera S",
              sku: "REM-S",
              attributes: [{ attributeId: "a-talle", value: "S" }],
            },
          ],
        }),
      );

      // Cada adaptador nombra el esquema del catálogo en sus sentencias: el elegido es
      // el dato de la operación, no el `search_path` del pool.
      expect((await catalog.articles().findById("p-1"))?.name).toBe("Remera");
      expect(await catalog.categories().findById("cat-ropa")).not.toBeNull();

      // Dos catálogos en el mismo servidor no se ven: cada uno tiene sus esquemas (S8).
      expect(await harness.categories.findById("cat-ropa")).toBeNull();
    } finally {
      await catalog.pool.query(
        `drop schema if exists ${catalog.schemas.join(", ")} cascade`,
      );
      await catalog.close();
    }
  });
});
