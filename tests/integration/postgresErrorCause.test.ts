import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Article from "../../src/core/domain/article/article.js";
import Category from "../../src/core/domain/category/category.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

/** El error que rechazó la operación, o `null` si no rechazó. */
const rejectionOf = async (operation: Promise<unknown>): Promise<unknown> => {
  try {
    await operation;
  } catch (error) {
    return error;
  }

  return null;
};

/** El `code` de PostgreSQL que quedó como causa del error traducido. */
const causeCodeOf = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const cause = (error as { cause?: unknown }).cause;

  if (typeof cause !== "object" || cause === null) {
    return undefined;
  }

  const code = (cause as { code?: unknown }).code;

  return typeof code === "string" ? code : undefined;
};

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
  });

  it("conserva la causa cuando la categoría declara un atributo que no está guardado", async () => {
    const error = await rejectionOf(
      harness.categories.save(new Category("cat-1", "Ropa", ["a-fantasma"])),
    );

    expect(error).toBeInstanceOf(Error);
    expect(causeCodeOf(error)).toBe("23503");
  });

  it("conserva la causa cuando el artículo queda sin su categoría", async () => {
    const article = new Article({
      id: "p-1",
      name: "Remera",
      category: new Category("cat-fantasma", "Fantasma"),
      attributes: [],
      variants: [{ id: "v-1", name: "Remera", sku: "REM-1", attributes: [] }],
    });

    const error = await rejectionOf(harness.articles.insert(article));

    expect(error).toBeInstanceOf(Error);
    expect(causeCodeOf(error)).toBe("23503");
  });
});
