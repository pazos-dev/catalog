import type {
  ProductFilter,
  ProductSort,
} from "../../../domain/product/productQuery.js";
import type ProductClassificationValue from "../../../domain/product/productValue.js";

/** Datos de entrada para crear un producto con su variante base. */
export type CreateProductInput = {
  /** Id nuevo; si se omite, lo genera la aplicación y la variante base lo reutiliza. */
  readonly id?: string;
  readonly name: string;
  readonly categoryId: string;
  /** Sku de la variante base; si se omite, lo compone la política de sku. */
  readonly sku?: string;
  /** Valores de las clasificaciones que describen el producto entero. */
  readonly values?: readonly ProductClassificationValue[];
};

/** Datos de entrada para agregar una variante a un producto existente. */
export type AddVariantInput = {
  /** Id nuevo; si se omite, lo genera la aplicación. */
  readonly id?: string;
  readonly sku: string;
  /** Valores de los ejes que cubre la variante. */
  readonly values?: readonly ProductClassificationValue[];
};

/** Datos de entrada para actualizar los datos propios del producto. */
export type UpdateProductInput = {
  /** Nombre nuevo; si se omite, conserva el actual. */
  readonly name?: string;
  /** Valores que describen el producto; si se omiten, conservan los actuales. */
  readonly values?: readonly ProductClassificationValue[];
};

/** Datos de entrada para actualizar una variante existente. */
export type UpdateVariantInput = {
  /** Sku nuevo: reemplaza el provisional de un borrador; si se omite, conserva el actual. */
  readonly sku?: string;
  /** Valores de los ejes de la variante; si se omiten, conservan los actuales. */
  readonly values?: readonly ProductClassificationValue[];
};

/** Eje de la grilla: la clasificación y las opciones que la variante puede tomar. */
export type VariantAxisInput = {
  readonly classificationId: string;
  readonly optionIds: readonly string[];
};

/** Datos de entrada para generar la grilla completa de variantes del producto. */
export type GenerateVariantsInput = {
  /** Ejes en orden: el primero varía más lento en el producto cartesiano. */
  readonly axes: readonly VariantAxisInput[];
};

/** Atributo del producto: la clasificación resuelta y el valor elegido. */
export type ProductAttribute = {
  readonly classificationId: string;
  readonly classificationName: string;
  /** Nombre de la opción elegida o texto libre; null si no se informó. */
  readonly value: string | null;
};

/** Combinación de la grilla que todavía no tiene variante. */
export type MissingVariantCombination = {
  /** Un atributo por eje, en el orden en que la categoría los declara. */
  readonly attributes: readonly ProductAttribute[];
};

/** Variante del producto con sus ejes ya resueltos. */
export type ProductVariantDescription = {
  readonly id: string;
  readonly sku: string;
  /** Un atributo por eje, en el orden en que la categoría los declara. */
  readonly attributes: readonly ProductAttribute[];
};

/** Vista del producto con sus clasificaciones y sus variantes resueltas. */
export type ProductDescription = {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  /**
   * Un atributo por clasificación que declare la categoría, en el orden en que
   * la categoría las declara. El id identifica y el nombre etiqueta: si la
   * clasificación se renombra, el id sigue siendo la referencia estable.
   */
  readonly attributes: readonly ProductAttribute[];
  /** Una entrada por variante, en el orden en que se guardaron. */
  readonly variants: readonly ProductVariantDescription[];
  /** Instante de creación en ISO-8601. */
  readonly createdAt: string;
  /** Instante de la última escritura en ISO-8601. */
  readonly updatedAt: string;
};

/**
 * Registro plano del producto: los campos fijos más una llave por clasificación
 * derivada de su nombre ("Marca" queda "marca", "Peso neto" queda "pesoNeto").
 */
export type FlatProduct = {
  readonly id: string;
  readonly name: string;
  /** Nombre de la categoría del producto. */
  readonly category: string;
  /** Instante de creación en ISO-8601. */
  readonly createdAt: string;
  /** Instante de la última escritura en ISO-8601. */
  readonly updatedAt: string;
  readonly [attribute: string]: string | null;
};

/** Ventana pedida para la página; cada extremo tiene su valor por defecto. */
export type SearchProductsPage = {
  readonly offset?: number;
  readonly limit?: number;
};

/** Datos de entrada para buscar una página de productos. */
export type SearchProductsInput = {
  readonly filter?: ProductFilter;
  readonly sort?: ProductSort;
  /** Primera página de 20 por defecto; el límite no pasa de 100. */
  readonly page?: SearchProductsPage;
  /** Deja solo las variantes que cumplen los filtros de ejes. */
  readonly pruneVariants?: boolean;
};

/** Página de productos ya proyectada, con la ventana que se devolvió. */
export type ProductPageResult = {
  readonly items: readonly ProductDescription[];
  /** Productos que cumplen el filtro, no variantes. */
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
};
