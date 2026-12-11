import Attribute from "../../core/domain/attribute/attribute.js";
import type AttributeRepository from "../../core/domain/attribute/attributeRepository.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import { diagnoseRows, type SqlSession } from "../session.js";
import {
  foreignKeyViolation,
  PostgresConstraintError,
} from "../shared/index.js";
import PostgresAttributeQueries from "./queries.js";

/**
 * Guarda los atributos en PostgreSQL.
 *
 * `save` es un upsert por id, igual que el adaptador en memoria: el primero que
 * se guarda con un id queda primero en `findAll`, y volver a guardarlo cambia sus
 * datos sin moverlo de lugar. Por eso la tabla lleva `saved_at`, que es el orden
 * de alta y no un dato del atributo.
 *
 * La baja no siempre se puede: una categoría que declara el atributo lo necesita
 * para que sus artículos se puedan leer, así que la clave foránea la rechaza y el
 * rechazo nombra el atributo y la categoría que lo declara (S13).
 *
 * Las escrituras piden la transacción de la sesión: adentro de una unidad de trabajo
 * más grande se unen a la de afuera, y sueltas corren en una propia (S1, S2). Las
 * lecturas se delegan a `PostgresAttributeQueries`. Cada sentencia nombra el esquema de
 * su dominio, así que no depende del `search_path` de la conexión.
 */
export default class PostgresAttributeRepository implements AttributeRepository {
  private readonly queries: PostgresAttributeQueries;
  /** El esquema de los atributos, ya validado como identificador. */
  private readonly own: string;
  /** El esquema de las categorías: la baja lee quién declara el atributo. */
  private readonly categories: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.attributes);
    this.categories = assertSchemaName(schemas.categories);
    this.queries = new PostgresAttributeQueries(session, schemas);
  }

  async findById(id: string): Promise<Attribute | null> {
    return this.queries.findById(id);
  }

  async findAll(): Promise<readonly Attribute[]> {
    return this.queries.findAll();
  }

  async save(attribute: Attribute): Promise<void> {
    await this.session.transaction(async () => {
      await this.session.query(
        `insert into ${this.own}.attributes (id, name, creates_variant)
       values ($1, $2, $3)
       on conflict (id) do update
         set name = excluded.name,
             creates_variant = excluded.creates_variant`,
        [attribute.id, attribute.name, attribute.createsVariant],
      );
    });
  }

  async remove(id: string): Promise<void> {
    try {
      await this.session.transaction(async () => {
        await this.session.query(
          `delete from ${this.own}.attributes where id = $1`,
          [id],
        );
      });
    } catch (error) {
      throw await this.translateRemoval(error, id);
    }
  }

  /**
   * Nombra el rechazo que dejó la clave foránea al quitar (S13).
   *
   * El atributo sigue guardado —la baja no se hizo—, así que la categoría que lo
   * declara todavía se puede nombrar. La lectura corre después del `rollback`, en una
   * transacción propia de la sesión, y ve lo mismo que vería en la conexión que falló.
   */
  private async translateRemoval(error: unknown, id: string): Promise<unknown> {
    if (!foreignKeyViolation(error)) {
      return error;
    }

    const rows = await diagnoseRows(() =>
      this.session.query<{ category_id: string }>(
        `select category_id from ${this.categories}.category_attributes
          where attribute_id = $1
          order by category_id collate "C"
          limit 1`,
        [id],
      ),
    );
    const declaring = rows[0]?.category_id;

    return new PostgresConstraintError(
      `el atributo ${id} todavía lo declara la categoría ${declaring ?? ""}: no se puede quitar mientras la categoría lo use`,
      { cause: error },
    );
  }
}
