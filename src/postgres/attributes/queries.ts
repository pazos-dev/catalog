import type { SqlSession } from "../session.js";

import Attribute from "../../core/domain/attribute/attribute.js";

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
 * Lee los atributos guardados en PostgreSQL.
 *
 * `findAll` los devuelve en el orden de alta: la tabla lleva `saved_at`, que es el
 * orden en que se guardaron y no un dato del atributo.
 *
 * Las dos lecturas son una sola sentencia, así que no necesitan una foto propia: van
 * por la sesión, que las corre en el cliente ambiente.
 */
export default class PostgresAttributeQueries {
  constructor(private readonly session: SqlSession) {}

  async findById(id: string): Promise<Attribute | null> {
    const { rows } = await this.session.query<AttributeRow>(
      `select ${COLUMNS} from attributes where id = $1`,
      [id],
    );
    const row = rows[0];

    return row === undefined ? null : toAttribute(row);
  }

  async findAll(): Promise<readonly Attribute[]> {
    const { rows } = await this.session.query<AttributeRow>(
      `select ${COLUMNS} from attributes order by saved_at`,
    );

    return rows.map(toAttribute);
  }
}
