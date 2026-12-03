import type Product from "./product.js";
import type { ProductFilter, ProductPage } from "./productQuery.js";

/**
 * Puerto de persistencia de productos: el motor no sabe dónde viven.
 *
 * Todo devuelve una promesa: un adaptador real (SQL, archivo, HTTP) no responde
 * en el acto.
 */
export default interface ProductRepository {
  findById(id: string): Promise<Product | null>;

  save(product: Product): Promise<void>;

  /** El motor deja de encontrarlo; borrar o marcar la fila es del repositorio. */
  remove(id: string): Promise<void>;

  /**
   * Devuelve la ventana pedida más el total del mismo filtro.
   *
   * El adaptador debe: filtrar por `text` sobre el nombre sin distinguir
   * mayúsculas ni acentos; ordenar por nombre con la misma regla de plegado y
   * desempatar por `id` para que las páginas sean estables; devolver `limit`
   * productos desde `offset` y, aparte, el total del filtro completo —no el de
   * la ventana—. Una ventana más allá del total devuelve `items` vacío con el
   * `total` intacto; no es un error. El filtro y la ventana los resuelve el
   * adaptador: no se lee todo para filtrar en memoria.
   */
  search(filter: ProductFilter): Promise<ProductPage>;
}
