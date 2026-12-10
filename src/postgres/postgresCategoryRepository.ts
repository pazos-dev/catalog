import type { Pool, PoolClient } from "pg";

import Category from "../core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../core/domain/category/categoryQuery.js";
import type CategoryRepository from "../core/domain/category/categoryRepository.js";
import { foldText } from "../core/domain/shared/foldText.js";
import foreignKeyViolation from "./foreignKeyViolation.js";
import withinSnapshot from "./withinSnapshot.js";

/** La fila tal como la devuelve Postgres: una categoría guardada. */
type CategoryRow = {
  id: string;
  name: string;
};

const COLUMNS = "id, name";

/**
 * Guarda las categorías en PostgreSQL, con los atributos que declara en orden.
 *
 * La búsqueda filtra y ordena por `name_folded`, la columna que escribe este
 * adaptador con `foldText`: la base no pliega, así que la regla es exactamente la
 * misma que la del adaptador en memoria y no depende de `unaccent` ni del
 * diccionario de la instalación (S8). El filtro usa `strpos` y no `like`, porque
 * un nombre con `%` o `_` no tiene por qué ser un comodín.
 *
 * Las dos referencias del esquema se hacen valer acá: guardar una categoría que
 * declara un atributo no guardado y quitarla mientras tiene artículos son bajas
 * que la clave foránea rechaza, y el rechazo se nombra para que se entienda sin
 * leer el código de Postgres (S13). No inventan un error de negocio: son fallas
 * técnicas del almacén, no un rechazo que el motor tenga que distinguir.
 *
 * La fila de la categoría y los atributos que declara son dos consultas, así que
 * la lectura corre entera en una sola foto (S14): leerlas sueltas devolvería el
 * nombre viejo con los atributos nuevos, o una categoría ya borrada con su lista.
 */
export default class PostgresCategoryRepository implements CategoryRepository {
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

  async save(category: Category): Promise<void> {
    const client = await this.pool.connect();

    try {
      await client.query("begin");
      await client.query(
        `insert into categories (id, name, name_folded)
         values ($1, $2, $3)
         on conflict (id) do update
           set name = excluded.name,
               name_folded = excluded.name_folded`,
        [category.id, category.name, foldText(category.name)],
      );

      // La lista se reemplaza entera: el orden lo declara la categoría, no la tabla.
      await client.query(
        "delete from category_attributes where category_id = $1",
        [category.id],
      );
      await client.query(
        `insert into category_attributes (category_id, position, attribute_id)
         select $1, (position - 1)::int, attribute_id
           from unnest($2::text[]) with ordinality as declared (attribute_id, position)`,
        [category.id, category.attributeIds],
      );

      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw await this.translate(error, client, category);
    } finally {
      client.release();
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.pool.query("delete from categories where id = $1", [id]);
    } catch (error) {
      throw this.translateRemoval(error, id);
    }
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

  /**
   * Nombra el rechazo que dejó una violación de clave foránea al guardar (S13).
   *
   * La única referencia que la escritura puede romper es la del atributo
   * declarado, así que el que falta es uno de los que la categoría declara. Se
   * busca cuál para nombrarlo; el rollback ya dejó la categoría como estaba, así
   * que no queda una fila a medias.
   */
  private async translate(
    error: unknown,
    client: PoolClient,
    category: Category,
  ): Promise<unknown> {
    if (!foreignKeyViolation(error)) {
      return error;
    }

    const { rows } = await client.query<{ id: string }>(
      "select id from attributes where id = any($1::text[])",
      [category.attributeIds],
    );
    const saved = new Set(rows.map((row) => row.id));
    const missing = category.attributeIds.find(
      (attributeId) => !saved.has(attributeId),
    );

    return new Error(
      `el atributo ${missing ?? category.attributeIds[0] ?? ""} no está guardado: ` +
        `la categoría ${category.id} lo declara`,
    );
  }

  /**
   * Nombra el rechazo que dejó una violación de clave foránea al quitar (S13).
   *
   * La única referencia que la baja puede romper es la del artículo, que lee su
   * categoría: sin ella el artículo guardado no se puede reconstruir.
   */
  private translateRemoval(error: unknown, id: string): unknown {
    if (!foreignKeyViolation(error)) {
      return error;
    }

    return new Error(
      `la categoría ${id} todavía tiene artículos: no se puede quitar mientras la usen`,
    );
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

    const byCategory = new Map<string, string[]>();

    for (const row of declared) {
      const ids = byCategory.get(row.category_id);

      if (ids === undefined) {
        byCategory.set(row.category_id, [row.attribute_id]);
        continue;
      }

      ids.push(row.attribute_id);
    }

    return rows.map(
      (row) => new Category(row.id, row.name, byCategory.get(row.id) ?? []),
    );
  }
}
