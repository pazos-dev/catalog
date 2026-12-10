import type { Pool } from "pg";

import Attribute from "../core/domain/attribute/attribute.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";
import foreignKeyViolation from "./foreignKeyViolation.js";
import { PostgresConstraintError } from "./postgresErrors.js";

/** La fila tal como la devuelve Postgres: un atributo guardado. */
type AttributeRow = {
  id: string;
  name: string;
  creates_variant: boolean;
};

const COLUMNS = "id, name, creates_variant";

const toAttribute = (row: AttributeRow): Attribute =>
  new Attribute(row.id, row.name, row.creates_variant);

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
 */
export default class PostgresAttributeRepository implements AttributeRepository {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Attribute | null> {
    const { rows } = await this.pool.query<AttributeRow>(
      `select ${COLUMNS} from attributes where id = $1`,
      [id],
    );
    const row = rows[0];

    return row === undefined ? null : toAttribute(row);
  }

  async findAll(): Promise<readonly Attribute[]> {
    const { rows } = await this.pool.query<AttributeRow>(
      `select ${COLUMNS} from attributes order by saved_at`,
    );

    return rows.map(toAttribute);
  }

  async save(attribute: Attribute): Promise<void> {
    await this.pool.query(
      `insert into attributes (id, name, creates_variant)
       values ($1, $2, $3)
       on conflict (id) do update
         set name = excluded.name,
             creates_variant = excluded.creates_variant`,
      [attribute.id, attribute.name, attribute.createsVariant],
    );
  }

  async remove(id: string): Promise<void> {
    try {
      await this.pool.query("delete from attributes where id = $1", [id]);
    } catch (error) {
      throw await this.translateRemoval(error, id);
    }
  }

  /**
   * Nombra el rechazo que dejó la clave foránea al quitar (S13).
   *
   * El atributo sigue guardado —la baja no se hizo—, así que la categoría que lo
   * declara todavía se puede nombrar.
   */
  private async translateRemoval(error: unknown, id: string): Promise<unknown> {
    if (!foreignKeyViolation(error)) {
      return error;
    }

    const { rows } = await this.pool.query<{ category_id: string }>(
      `select category_id from category_attributes
        where attribute_id = $1
        order by category_id collate "C"
        limit 1`,
      [id],
    );
    const declaring = rows[0]?.category_id;

    return new PostgresConstraintError(
      `el atributo ${id} todavía lo declara la categoría ${declaring ?? ""}: no se puede quitar mientras la categoría lo use`,
      { cause: error },
    );
  }
}
