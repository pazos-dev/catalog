import { describe, expect, it } from "vitest";

import Attribute from "../../src/core/domain/attribute/attribute.js";
import InMemoryAttributeRepository from "../../src/infrastructure/inMemoryAttributeRepository.js";

describe("InMemoryAttributeRepository", () => {
  it("guarda y encuentra un atributo por id", () => {
    const repository = new InMemoryAttributeRepository();
    const attribute = new Attribute("at-1", "Marca");

    repository.save(attribute);

    expect(repository.findById("at-1")).toBe(attribute);
  });

  it("devuelve null cuando no lo tiene", () => {
    expect(new InMemoryAttributeRepository().findById("at-1")).toBeNull();
  });

  it("lista todos los atributos guardados", () => {
    const repository = new InMemoryAttributeRepository();
    repository.save(new Attribute("at-1", "Marca"));
    repository.save(new Attribute("at-2", "Color", true));

    expect(repository.findAll().map((attribute) => attribute.id)).toEqual([
      "at-1",
      "at-2",
    ]);
  });

  it("reemplaza el atributo que ya tenía ese id", () => {
    const repository = new InMemoryAttributeRepository();
    repository.save(new Attribute("at-1", "Marca"));

    const updated = new Attribute("at-1", "Marca", true);
    repository.save(updated);

    expect(repository.findById("at-1")).toBe(updated);
    expect(repository.findAll()).toHaveLength(1);
  });

  it("deja de encontrar el atributo eliminado", () => {
    const repository = new InMemoryAttributeRepository();
    repository.save(new Attribute("at-1", "Marca"));

    repository.remove("at-1");

    expect(repository.findById("at-1")).toBeNull();
    expect(repository.findAll()).toEqual([]);
  });
});
