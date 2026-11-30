import { describe, expect, it } from "vitest";

import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import { InvalidAttributeError } from "../../../../src/core/domain/attribute/attributeErrors.js";

describe("Attribute", () => {
  it("expone los datos recibidos", () => {
    const attribute = new Attribute("at-1", "Marca");

    expect(attribute.id).toBe("at-1");
    expect(attribute.name).toBe("Marca");
  });

  it("no crea variantes por defecto", () => {
    expect(new Attribute("at-1", "Marca").createsVariant).toBe(false);
  });

  it("declara que crea variantes", () => {
    const attribute = new Attribute("at-1", "Color", true);

    expect(attribute.createsVariant).toBe(true);
  });

  it("cambia si crea variantes", () => {
    const attribute = new Attribute("at-1", "Color");

    attribute.setCreatesVariant(true);

    expect(attribute.createsVariant).toBe(true);
  });

  it("vuelve a no crear variantes", () => {
    const attribute = new Attribute("at-1", "Color", true);

    attribute.setCreatesVariant(false);

    expect(attribute.createsVariant).toBe(false);
  });

  it("conserva id y nombre al cambiar si crea variantes", () => {
    const attribute = new Attribute("at-1", "Color");

    attribute.setCreatesVariant(true);

    expect(attribute.id).toBe("at-1");
    expect(attribute.name).toBe("Color");
  });

  it("no deja cambiar el id ni el nombre", () => {
    const attribute = new Attribute("at-1", "Marca");

    expect(Reflect.set(attribute, "id", "at-9")).toBe(false);
    expect(Reflect.set(attribute, "name", "Color")).toBe(false);

    expect(attribute.id).toBe("at-1");
    expect(attribute.name).toBe("Marca");
  });

  it("rechaza un id en blanco", () => {
    expect(() => new Attribute("   ", "Marca")).toThrow(InvalidAttributeError);
    expect(() => new Attribute("", "Marca")).toThrow(
      "el id no puede estar vacío",
    );
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => new Attribute("at-1", "  ")).toThrow(InvalidAttributeError);
    expect(() => new Attribute("at-1", "  ")).toThrow(
      "el nombre no puede estar vacío",
    );
  });

  it("publica un código de error estable", () => {
    expect(() => new Attribute("", "Marca")).toThrow(
      expect.objectContaining({ code: "ATTRIBUTE_INVALID" }),
    );
  });
});
