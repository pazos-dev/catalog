import Category from "../../core/domain/category/category.js";
import type {
  CategoryFilter,
  CategoryPage,
} from "../../core/domain/category/categoryQuery.js";
import type CategoryRepository from "../../core/domain/category/categoryRepository.js";
import { foldText } from "../../core/domain/shared/foldText.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import { diagnoseRows, type SqlSession } from "../session.js";
import {
  foreignKeyViolation,
  PostgresConstraintError,
} from "../shared/index.js";
import PostgresCategoryQueries from "./queries.js";

/**
 * Guarda las categorías en PostgreSQL, con los atributos que declara en orden.
 *
 * Las dos referencias del esquema se hacen valer acá: guardar una categoría que
 * declara un atributo no guardado y quitarla mientras tiene artículos son bajas
 * que la clave foránea rechaza, y el rechazo se nombra para que se entienda sin
 * leer el código de Postgres (S13). No inventan un error de negocio: son fallas
 * técnicas del almacén, no un rechazo que el motor tenga que distinguir.
 *
 * Las escrituras piden la transacción de la sesión: adentro de una unidad de trabajo
 * más grande se unen a la de afuera, y sueltas corren en una propia (S1, S2). Las
 * lecturas —la categoría con sus atributos y la búsqueda— se delegan a
 * `PostgresCategoryQueries`, que las corre en una sola foto (S14). Cada sentencia nombra
 * el esquema de su dominio, así que ninguna depende del `search_path`.
 */
export default class PostgresCategoryRepository implements CategoryRepository {
  private readonly queries: PostgresCategoryQueries;
  /** El esquema de las categorías, ya validado como identificador. */
  private readonly own: string;
  /** El esquema de los atributos: el guardado comprueba cuál declaró la categoría. */
  private readonly attributes: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.categories);
    this.attributes = assertSchemaName(schemas.attributes);
    this.queries = new PostgresCategoryQueries(session, schemas);
  }

  async findById(id: string): Promise<Category | null> {
    return this.queries.findById(id);
  }

  async save(category: Category): Promise<void> {
    try {
      await this.session.transaction(async () => {
        await this.session.query(
          `insert into ${this.own}.categories (id, name, name_folded)
         values ($1, $2, $3)
         on conflict (id) do update
           set name = excluded.name,
               name_folded = excluded.name_folded`,
          [category.id, category.name, foldText(category.name)],
        );

        // La lista se reemplaza entera: el orden lo declara la categoría, no la tabla.
        await this.session.query(
          `delete from ${this.own}.category_attributes where category_id = $1`,
          [category.id],
        );
        await this.session.query(
          `insert into ${this.own}.category_attributes (category_id, position, attribute_id)
         select $1, (position - 1)::int, attribute_id
           from unnest($2::text[]) with ordinality as declared (attribute_id, position)`,
          [category.id, category.attributeIds],
        );
      });
    } catch (error) {
      throw await this.translate(error, category);
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.session.transaction(async () => {
        await this.session.query(
          `delete from ${this.own}.categories where id = $1`,
          [id],
        );
      });
    } catch (error) {
      throw this.translateRemoval(error, id);
    }
  }

  async search(filter: CategoryFilter): Promise<CategoryPage> {
    return this.queries.search(filter);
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
    category: Category,
  ): Promise<unknown> {
    if (!foreignKeyViolation(error)) {
      return error;
    }

    const rows = await diagnoseRows(() =>
      this.session.query<{ id: string }>(
        `select id from ${this.attributes}.attributes where id = any($1::text[])`,
        [category.attributeIds],
      ),
    );
    const saved = new Set(rows.map((row) => row.id));
    const missing = category.attributeIds.find(
      (attributeId) => !saved.has(attributeId),
    );

    return new PostgresConstraintError(
      `el atributo ${missing ?? category.attributeIds[0] ?? ""} no está guardado: ` +
        `la categoría ${category.id} lo declara`,
      { cause: error },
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

    return new PostgresConstraintError(
      `la categoría ${id} todavía tiene artículos: no se puede quitar mientras la usen`,
      { cause: error },
    );
  }
}
