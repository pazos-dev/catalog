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
   * El adaptador filtra por `text` sobre el nombre sin distinguir mayúsculas ni
   * acentos, ordena por nombre plegado y desempata por `id` para que las páginas
   * sean estables. `total` cuenta el filtro completo, no la ventana, y
   * `catalogTotal` cuenta el catálogo entero sin filtro. Una ventana más allá
   * del total devuelve `items` vacío: no es un error.
   */
  search(filter: ProductFilter): Promise<ProductPage>;
}
