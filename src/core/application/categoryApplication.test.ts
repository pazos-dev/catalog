import { describe, expect, it } from "vitest";

import { CategoryNotFoundError } from "./applicationErrors.js";
import CategoryApplication from "./categoryApplication.js";
import InMemoryCategoryRepository from "../../infrastructure/inMemoryCategoryRepository.js";

const crearAplicacion = () =>
  new CategoryApplication(new InMemoryCategoryRepository());

describe("CategoryApplication", () => {
  it("crea la categoría y la deja guardada", () => {
    const aplicacion = crearAplicacion();
    const category = aplicacion.create("cat-1", "Carnes", ["c1"]);

    expect(aplicacion.find("cat-1")).toBe(category);
    expect(category.name).toBe("Carnes");
  });

  it("devuelve null al buscar una categoría inexistente", () => {
    expect(crearAplicacion().find("cat-9")).toBeNull();
  });

  it("falla con código estable al requerir una categoría inexistente", () => {
    expect(() => crearAplicacion().require("cat-9")).toThrow(
      CategoryNotFoundError,
    );
    expect(() => crearAplicacion().require("cat-9")).toThrow(
      expect.objectContaining({ code: "CATEGORY_NOT_FOUND" }),
    );
  });

  it("no guarda nada cuando el dominio rechaza los datos", () => {
    const aplicacion = crearAplicacion();

    expect(() => aplicacion.create("cat-1", "  ")).toThrow();
    expect(aplicacion.find("cat-1")).toBeNull();
  });
});
