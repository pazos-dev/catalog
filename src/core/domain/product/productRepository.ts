import type Product from "./product.js";
import type {
  ProductCategoryCount,
  ProductPage,
  ProductQuery,
} from "./productQuery.js";

/** Puerto de persistencia de productos. Las lecturas devuelven solo productos vivos. */
export default abstract class ProductRepository {
  abstract findById(id: string): Product | null;

  abstract findAll(): readonly Product[];

  /**
   * Devuelve los productos que llevan alguno de esos skus en alguna variante.
   * Todo el lote en una sola lectura: un adaptador real lo traduce a una
   * consulta por índice y el motor nunca materializa el catálogo para validar
   * un sku.
   */
  abstract findOwnersOfSkus(skus: readonly string[]): readonly Product[];

  /**
   * Devuelve la página pedida y el total de los productos que cumplen el mismo
   * filtro. El orden desempata siempre por id, así la página no se descoloca.
   *
   * La consulta llega ya validada por la capa de aplicación: el adaptador no
   * recorta el límite ni corrige el offset. `text` coincide sin distinguir
   * mayúsculas ni acentos y un texto en blanco no restringe; cada adaptador
   * implementa esa comparación con su propia colación. Cuando el filtro declara
   * `axisValues`, todo producto devuelto tiene al menos una variante que los
   * cumple, porque la poda de la proyección no vuelve a comprobarlo.
   */
  abstract search(query: ProductQuery): ProductPage;

  /** Verdadero cuando algún producto pertenece a esa categoría. */
  abstract existsUsingCategory(categoryId: string): boolean;

  /**
   * Id de la primera de esas opciones que algún producto usa, como valor que lo
   * describe o como eje de una variante; null si ninguna. Una sola respuesta
   * para todo el lote: el motor no recorre el catálogo.
   */
  abstract firstUsedOption(
    classificationId: string,
    optionIds: readonly string[],
  ): string | null;

  /** Cuántos productos tiene cada categoría, ordenado por id de categoría. */
  abstract countByCategory(): readonly ProductCategoryCount[];

  abstract save(product: Product): void;

  /**
   * Guarda el producto solo si el almacenado sigue siendo el que se leyó.
   * Devuelve falso cuando otra escritura lo reemplazó y por eso no guardó nada.
   */
  abstract saveIfUnchanged(previous: Product, next: Product): boolean;

  /**
   * Elimina el producto solo si el almacenado sigue siendo el que se leyó.
   * Devuelve falso cuando otra escritura lo reemplazó y por eso no eliminó nada.
   * Puede borrar la fila o marcarla: el motor solo deja de encontrarlo.
   */
  abstract removeIfUnchanged(previous: Product): boolean;
}
