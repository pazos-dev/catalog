import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  ArticleAlreadyExistsError,
  ArticleStaleError,
} from "../../src/core/application/article/articleErrors.js";
import Article from "../../src/core/domain/article/article.js";
import { SkuAlreadyExistsError } from "../../src/core/domain/article/articleErrors.js";
import Attribute from "../../src/core/domain/attribute/attribute.js";
import Category from "../../src/core/domain/category/category.js";
import InfrastructureError from "../../src/infrastructure/infrastructureError.js";
import {
  Postgres,
  PostgresConstraintError,
  PostgresSchemaMismatchError,
  PostgresStoreInconsistentError,
  PostgresTransactionCloseError,
} from "../../src/postgres/index.js";
import { causeCodeOf, rejectionOf } from "./codeOf.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";
import racingPool from "./racingPool.js";

const brand = new Attribute("a-marca", "Marca");
const clothing = new Category("cat-ropa", "Ropa", ["a-marca"]);
const phones = new Category("cat-cel", "Celulares", ["a-marca"]);

/** Un artículo simple, con una sola variante, para las carreras de traducción. */
const phone = (id: string, sku: string): Article =>
  new Article({
    id,
    name: "Celular",
    category: phones,
    attributes: [brand],
    values: [{ attributeId: "a-marca", value: "Apple" }],
    variants: [{ id: `v-${id}`, name: "Celular", sku, attributes: [] }],
  });

describe("errores traducidos del adaptador Postgres", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("cause");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await harness.attributes.save(brand);
    await harness.categories.save(clothing);
    await harness.categories.save(phones);
  });

  it("nombra la restricción cuando la categoría declara un atributo que no está guardado", async () => {
    const error = await rejectionOf(
      harness.categories.save(new Category("cat-1", "Ropa", ["a-fantasma"])),
    );

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");
  });

  it("nombra la restricción cuando el artículo queda sin su categoría", async () => {
    const article = new Article({
      id: "p-1",
      name: "Remera",
      category: new Category("cat-fantasma", "Fantasma"),
      attributes: [],
      variants: [{ id: "v-1", name: "Remera", sku: "REM-1", attributes: [] }],
    });

    const error = await rejectionOf(harness.articles.insert(article));

    expect(error).toBeInstanceOf(PostgresConstraintError);
    expect((error as { code?: string }).code).toBe("POSTGRES_CONSTRAINT");
    expect(causeCodeOf(error)).toBe("23503");
  });

  it("conserva la causa al traducir la clave primaria del artículo", async () => {
    // El alta del otro artículo entra después del chequeo de existencia, así que la
    // que rechaza es la clave primaria: la traducción no puede perder ese error.
    const late = Postgres.articles(
      racingPool(
        harness.pool,
        () => harness.articles.insert(phone("p-a", "SKU-A")),
        /select 1 from \w+\.articles/,
      ),
      harness.catalogName,
    );

    const error = await rejectionOf(late.insert(phone("p-a", "SKU-B")));

    expect(error).toBeInstanceOf(ArticleAlreadyExistsError);
    expect((error as { code?: string }).code).toBe("ARTICLE_ALREADY_EXISTS");
    expect(causeCodeOf(error)).toBe("23505");
  });

  it("conserva la causa al traducir el sku único de la variante", async () => {
    const late = Postgres.articles(
      racingPool(
        harness.pool,
        () => harness.articles.insert(phone("p-b", "MISMO-SKU")),
        /not \(id = any/,
      ),
      harness.catalogName,
    );

    const error = await rejectionOf(late.insert(phone("p-a", "MISMO-SKU")));

    expect(error).toBeInstanceOf(SkuAlreadyExistsError);
    expect((error as { code?: string }).code).toBe("SKU_ALREADY_EXISTS");
    expect(causeCodeOf(error)).toBe("23505");
  });

  it("nombra la inconsistencia del almacén cuando falta un atributo declarado", async () => {
    await harness.categories.save(new Category("cat-1", "Ropa", ["a-marca"]));
    await harness.articles.insert(
      new Article({
        id: "p-1",
        name: "Remera",
        category: new Category("cat-1", "Ropa", ["a-marca"]),
        attributes: [brand],
        values: [{ attributeId: "a-marca", value: "Nike" }],
        variants: [{ id: "v-1", name: "Remera", sku: "REM-1", attributes: [] }],
      }),
    );

    // El esquema impide este estado: se quita la referencia que lo impide para
    // llegar a la rama defensiva del lector (S18).
    // Dos referencias: la de categoría y la del atributo. Se quita la del
    // atributo, que es la que acepta el id fantasma.
    const { rows } = await harness.pool.query<{ name: string }>(
      `select conname as name from pg_constraint
        where conrelid = 'category_attributes'::regclass and contype = 'f'
          and pg_get_constraintdef(oid) like '%attribute_id%'`,
    );
    await harness.pool.query(
      `alter table category_attributes drop constraint "${rows[0]?.name ?? ""}"`,
    );
    await harness.pool.query(
      "insert into category_attributes (category_id, position, attribute_id) values ('cat-1', 1, 'a-fantasma')",
    );

    const error = await rejectionOf(harness.articles.findById("p-1"));

    expect(error).toBeInstanceOf(PostgresStoreInconsistentError);
    expect((error as { code?: string }).code).toBe(
      "POSTGRES_STORE_INCONSISTENT",
    );
  });
});

describe("mapa de errores de infraestructura", () => {
  const cases: readonly (readonly [
    new (message: string) => InfrastructureError,
    string,
  ])[] = [
    [PostgresConstraintError, "POSTGRES_CONSTRAINT"],
    [PostgresSchemaMismatchError, "POSTGRES_SCHEMA_MISMATCH"],
    [PostgresStoreInconsistentError, "POSTGRES_STORE_INCONSISTENT"],
    [PostgresTransactionCloseError, "POSTGRES_TRANSACTION_CLOSE"],
  ];

  it.each(cases)(
    "%o se distingue por clase y por código",
    (ErrorClass, code) => {
      const error = new ErrorClass("falla de prueba");

      expect(error).toBeInstanceOf(InfrastructureError);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe(ErrorClass.name);
      expect(error.code).toBe(code);
      expect(error.message).toBe("falla de prueba");
    },
  );

  it("los errores de negocio reenvían la causa que reciben", () => {
    const cause = new Error("causa original");

    expect(new SkuAlreadyExistsError("SKU-1", { cause }).cause).toBe(cause);
    expect(new ArticleStaleError("p-1", 1, { cause }).cause).toBe(cause);
  });
});
