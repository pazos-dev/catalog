import type { Pool, PoolClient } from "pg";

import Category from "../../core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../../core/domain/category/categoryQuery.js";
import { foldText } from "../../core/domain/shared/foldText.js";
import { groupRows, withinSnapshot } from "../shared/index.js";

/** La fila tal como la devuelve Postgres: una categoría guardada. */
type CategoryRow = {
  id: string;
  name: string;
};

const COLUMNS = "id, name";

/**
 * Lee las categorías guardadas en PostgreSQL, con los atributos que declaran en
 * orden.
 *
 * La búsqueda filtra y ordena por `name_folded`, la columna que escribe el
 * repositorio con `foldText`: la base no pliega, así que la regla es exactamente
 * la misma que la del adaptador en memoria y no depende de `unaccent` ni del
 * diccionario de la instalación (S8). El filtro usa `strpos` y no `like`, porque
 * un nombre con `%` o `_` no tiene por qué ser un comodín.
 *
 * La fila de la categoría y los atributos que declara son dos consultas, así que
 * la lectura corre entera en una sola foto (S14): leerlas sueltas devolvería el
 * nombre viejo con los atributos nuevos, o una categoría ya borrada con su lista.
 */
export default class PostgresCategoryQueries {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Category | null> {
    return withinSnapshot(this.pool, async (client) => {
      const { rows } = await client.query<CategoryRow>(
        `select ${COLUMNS} from categories where id = $1`,
        [id],
      );
      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      return new Category(
        row.id,
        row.name,
        await this.attributeIdsOf(client, row.id),
      );
    });
  }

  async search(filter: CategoryFilter): Promise<CategoryPage> {
    // `null` desactiva el filtro: una sola consulta sirve para los dos casos.
    const folded = filter.text === undefined ? null : foldText(filter.text);
    const where = "($1::text is null or strpos(name_folded, $1) > 0)";

    return withinSnapshot(this.pool, async (client) => {
      // En serie: la conexión de la foto corre una consulta por vez.
      const page = await client.query<CategoryRow>(
        `select ${COLUMNS} from categories
          where ${where}
          order by name_folded collate "C", id collate "C"
          limit $2 offset $3`,
        [folded, filter.limit, filter.offset],
      );
      const count = await client.query<{ total: number }>(
        `select count(*)::int as total from categories where ${where}`,
        [folded],
      );

      return {
        items: await this.withAttributeIds(client, page.rows),
        // Total del filtro completo, no el de la ventana devuelta.
        total: count.rows[0]?.total ?? 0,
      };
    });
  }

  /** Los ids que declara, en el orden en que los declaró. */
  private async attributeIdsOf(
    client: PoolClient,
    categoryId: string,
  ): Promise<readonly string[]> {
    const { rows } = await client.query<{ attribute_id: string }>(
      `select attribute_id from category_attributes
        where category_id = $1
        order by position`,
      [categoryId],
    );

    return rows.map((row) => row.attribute_id);
  }

  /** La página con sus atributos, en una sola consulta para toda la ventana. */
  private async withAttributeIds(
    client: PoolClient,
    rows: readonly CategoryRow[],
  ): Promise<readonly Category[]> {
    if (rows.length === 0) {
      return [];
    }

    const { rows: declared } = await client.query<{
      category_id: string;
      attribute_id: string;
    }>(
      `select category_id, attribute_id from category_attributes
        where category_id = any($1::text[])
        order by category_id, position`,
      [rows.map((row) => row.id)],
    );

    const byCategory = groupRows(
      declared,
      (row) => row.category_id,
      (row) => row.attribute_id,
    );

    return rows.map(
      (row) => new Category(row.id, row.name, byCategory.get(row.id) ?? []),
    );
  }
}
