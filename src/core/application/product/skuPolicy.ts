import type Product from "../../domain/product/product.js";
import { SkuInUseError, SkuPolicyExhaustedError } from "./productErrors.js";

/** Intentos que la política puede proponer antes de darse por vencida. */
export const MAX_SKU_ATTEMPTS = 100;

/** Datos que la política recibe: decide sin ver el catálogo. */
export type SkuContext = {
  readonly productName: string;
  readonly productId: string;
  readonly categoryId: string;
  /** 0 en el primer intento; el motor sube de a uno si el sku ya existe. */
  readonly attempt: number;
};

/** Decisión de negocio: compone el sku del producto a partir del contexto. */
export type SkuPolicy = (context: SkuContext) => string;

/** Nombre normalizado: las partes alfanuméricas en mayúsculas, unidas por guiones. */
const normalizedName = (name: string): string =>
  name
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.toUpperCase())
    .join("-");

/** Política por defecto: BRR-<nombre normalizado> y el número de intento si hace falta. */
export const defaultSkuPolicy: SkuPolicy = ({ productName, attempt }) => {
  const base = `BRR-${normalizedName(productName) || "SKU"}`;

  return attempt === 0 ? base : `${base}-${attempt + 1}`;
};
