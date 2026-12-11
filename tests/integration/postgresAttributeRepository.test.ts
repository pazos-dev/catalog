import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import { openHarness, type PostgresHarness } from "./postgresHarness.js";

describe("PostgresAttributeRepository", () => {
  let harness: PostgresHarness;

  beforeAll(async () => {
    harness = await openHarness("attributes");
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  it("guarda un atributo y lo encuentra por id", async () => {
    await harness.attributes.save(new Attribute("a-marca", "Marca", true));

    const found = await harness.attributes.findById("a-marca");

    expect(found?.id).toBe("a-marca");
    expect(found?.name).toBe("Marca");
    expect(found?.createsVariant).toBe(true);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await harness.attributes.findById("a-marca")).toBeNull();
  });

  it("devuelve los atributos en el orden en que se guardaron", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));
    await harness.attributes.save(new Attribute("a-color", "Color"));
    await harness.attributes.save(new Attribute("a-marca", "Marca"));

    const all = await harness.attributes.findAll();

    expect(all.map((attribute) => attribute.id)).toEqual([
      "a-talle",
      "a-color",
      "a-marca",
    ]);
  });

  it("vuelve a guardar el mismo id con los datos nuevos sin moverlo de lugar", async () => {
    await harness.attributes.save(new Attribute("a-talle", "Talle"));
    await harness.attributes.save(new Attribute("a-color", "Color"));

    await harness.attributes.save(
      new Attribute("a-talle", "Talle único", true),
    );

    const all = await harness.attributes.findAll();

    expect(all.map((attribute) => attribute.id)).toEqual([
      "a-talle",
      "a-color",
    ]);
    expect(all[0]?.name).toBe("Talle único");
    expect(all[0]?.createsVariant).toBe(true);
  });

  it("quita el atributo y deja de encontrarlo", async () => {
    await harness.attributes.save(new Attribute("a-marca", "Marca"));

    await harness.attributes.remove("a-marca");

    expect(await harness.attributes.findById("a-marca")).toBeNull();
    expect(await harness.attributes.findAll()).toEqual([]);
  });

  it("no falla al quitar un atributo que no está", async () => {
    await expect(harness.attributes.remove("a-marca")).resolves.toBeUndefined();
  });
});
