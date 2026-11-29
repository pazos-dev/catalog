import { describe, expect, it } from "vitest";

import { ProductNotFoundError } from "../../../../src/core/application/product/productErrors.js";
import { SkuInUseError } from "../../../../src/core/application/product/productErrors.js";
import ApplicationError from "../../../../src/core/application/shared/applicationError.js";

describe("ApplicationError", () => {
  it("reporta el nombre del error concreto para distinguirlo en un log", () => {
    expect(new ProductNotFoundError("p-1").name).toBe("ProductNotFoundError");
    expect(new SkuInUseError("SKU-1", "p-1").name).toBe("SkuInUseError");
  });

  it("conserva el código estable y el mensaje", () => {
    const error = new ProductNotFoundError("p-1");

    expect(error.code).toBe("PRODUCT_NOT_FOUND");
    expect(error.message).toBe("No existe el producto p-1");
  });

  it("sigue siendo una instancia de Error y de la base", () => {
    const error = new ProductNotFoundError("p-1");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApplicationError);
  });
});
