import { describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import InMemoryAttributeRepository from "../../src/infrastructure/inMemoryAttributeRepository.js";

describe("InMemoryAttributeRepository", () => {
  it("guarda y encuentra un atributo por id", async () => {
    const repository = new InMemoryAttributeRepository();
    const attribute = new Attribute("at-1", "Marca");

    await repository.save(attribute);

    expect(await repository.findById("at-1")).toBe(attribute);
  });

  it("devuelve null cuando no lo tiene", async () => {
    expect(await new InMemoryAttributeRepository().findById("at-1")).toBeNull();
  });

  it("lista todos los atributos guardados", async () => {
    const repository = new InMemoryAttributeRepository();
    await repository.save(new Attribute("at-1", "Marca"));
    await repository.save(new Attribute("at-2", "Color", true));

    expect(
      (await repository.findAll()).map((attribute) => attribute.id),
    ).toEqual(["at-1", "at-2"]);
  });

  it("reemplaza el atributo que ya tenía ese id", async () => {
    const repository = new InMemoryAttributeRepository();
    await repository.save(new Attribute("at-1", "Marca"));

    const updated = new Attribute("at-1", "Marca", true);
    await repository.save(updated);

    expect(await repository.findById("at-1")).toBe(updated);
    expect(await repository.findAll()).toHaveLength(1);
  });

  it("deja de encontrar el atributo eliminado", async () => {
    const repository = new InMemoryAttributeRepository();
    await repository.save(new Attribute("at-1", "Marca"));

    await repository.remove("at-1");

    expect(await repository.findById("at-1")).toBeNull();
    expect(await repository.findAll()).toEqual([]);
  });
});
