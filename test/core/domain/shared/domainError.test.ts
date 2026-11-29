import { describe, expect, it } from "vitest";

import { InvalidProductError } from "../../../../src/core/domain/product/productErrors.js";
import DomainError from "../../../../src/core/domain/shared/domainError.js";

describe("DomainError", () => {
  it("reporta el nombre del error concreto para distinguirlo en un log", () => {
    expect(new InvalidProductError("el nombre no puede estar vacío").name).toBe(
      "InvalidProductError",
    );
  });

  it("sigue siendo una instancia de Error y de la base", () => {
    const error = new InvalidProductError("el nombre no puede estar vacío");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(DomainError);
  });
});
