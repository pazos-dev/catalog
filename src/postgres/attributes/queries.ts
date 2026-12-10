import Attribute from "../../core/domain/attribute/attribute.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import type { SqlSession } from "../session.js";

/** La fila tal como la devuelve Postgres: un atributo guardado. */
type AttributeRow = {
  id: string;
  name: string;
  creates_variant: boolean;
};

const toAttribute = (row: AttributeRow): Attribute =>
  new Attribute(row.id, row.name, row.creates_variant);

/**
 * Lee los atributos guardados en PostgreSQL.
 *
 * `findAll` los devuelve en el orden de alta: la tabla lleva `saved_at`, que es el
 * orden en que se guardaron y no un dato del atributo.
 *
 * Las dos lecturas son una sola sentencia, así que no necesitan una foto propia: van
 * por la sesión, que las corre en el cliente ambiente. Cada sentencia nombra el esquema
 * de su dominio, así que no dependen del `search_path` de la conexión.
 */
export default class PostgresAttributeQueries {
  /** Las columnas de la tabla, en el orden de la fila. */
  private readonly columns = "id, name, creates_variant";
  /** El esquema de los atributos, ya validado como identificador. */
  private readonly own: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.attributes);
  }

  async findById(id: string): Promise<Attribute | null> {
    const { rows } = await this.session.query<AttributeRow>(
      `select ${this.columns} from ${this.own}.attributes where id = $1`,
      [id],
    );
    const row = rows[0];

    return row === undefined ? null : toAttribute(row);
  }

  async findAll(): Promise<readonly Attribute[]> {
    const { rows } = await this.session.query<AttributeRow>(
      `select ${this.columns} from ${this.own}.attributes order by saved_at`,
    );

    return rows.map(toAttribute);
  }
}
