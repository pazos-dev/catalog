import Compatibility, {
  comparableValue,
  type CompatibilityValue,
} from "../../core/domain/compatibility/compatibility.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import { inSnapshot, type SqlSession } from "../session.js";
import { groupRows } from "../shared/index.js";

/** La fila del enunciado, sin su objetivo. */
type CompatibilityRow = {
  id: string;
  article_id: string;
  effect: "include" | "exclude";
};

/** Un par del objetivo guardado. */
type TargetRow = {
  compatibility_id: string;
  attribute_id: string;
  value: string;
};

/**
 * La clave de un par: el atributo y el valor plegado, serializados.
 *
 * Es la misma regla que usa la búsqueda, así que la firma que decide un duplicado
 * y el equipo que decide una coincidencia no pueden discrepar. La serialización no
 * necesita separador, así que ningún id ni valor puede imitar el corte.
 *
 * Vive acá, junto a la búsqueda que la aplica al equipo, y la firma del repositorio
 * la importa: no hay dos copias de la regla.
 */
export const pairKey = (pair: CompatibilityValue): string =>
  JSON.stringify([pair.attributeId, comparableValue(pair.value)]);

/**
 * Lee las compatibilidades guardadas en PostgreSQL.
 *
 * La lectura por equipo cuenta los pares cubiertos y los compara con los que el
 * enunciado exige: entra por el índice de pares y no recorre el catálogo. Cubre
 * cuando están todos los pares del objetivo; el objetivo vacío no tiene ninguno
 * que exigir, así que cubre cualquier equipo y sale de su índice parcial.
 *
 * Ese objetivo vacío es lo que hace que la lectura tenga que ir entera en una sola
 * foto (S14): el enunciado y sus pares son dos consultas, y leerlos sueltos devuelve
 * un enunciado cuyo objetivo quedó vacío por una baja concurrente, que cubre
 * cualquier equipo y cambia la decisión de include/exclude. La consulta de ids y la
 * carga van en la misma foto.
 *
 * Cada sentencia nombra el esquema de las compatibilidades, así que ninguna depende del
 * `search_path` de la conexión.
 */
export default class PostgresCompatibilityQueries {
  /** Las columnas de la tabla, en el orden de la fila. */
  private readonly columns = "id, article_id, effect";
  /** El esquema de las compatibilidades, ya validado como identificador. */
  private readonly own: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.compatibilities);
  }

  async findById(id: string): Promise<Compatibility | null> {
    return inSnapshot(this.session, async () => {
      const found = await this.load([id]);

      return found[0] ?? null;
    });
  }

  async findByArticleId(articleId: string): Promise<readonly Compatibility[]> {
    return inSnapshot(this.session, async () => {
      const { rows } = await this.session.query<{ id: string }>(
        `select id from ${this.own}.compatibilities
          where article_id = $1
          order by declared_at, id collate "C"`,
        [articleId],
      );

      return this.load(rows.map((row) => row.id));
    });
  }

  async findMatching(
    values: readonly CompatibilityValue[],
  ): Promise<readonly Compatibility[]> {
    // Un equipo repite pares cuando el llamador los repite: se deduplican antes
    // de contar, porque un par contado dos veces completaría un objetivo ajeno.
    const equipment = [
      ...new Map(values.map((pair) => [pairKey(pair), pair])).values(),
    ];

    return inSnapshot(this.session, async () => {
      const { rows } = await this.session.query<{ id: string }>(
        `with equipment as (
           select * from unnest($1::text[], $2::text[])
             as pair (attribute_id, value_folded)
         ), hits as (
           select t.compatibility_id, count(*)::int as covered
             from ${this.own}.compatibility_targets t
             join equipment e
               on e.attribute_id = t.attribute_id
              and e.value_folded = t.value_folded
            group by t.compatibility_id
         )
         select id from (
           -- El objetivo vacío cubre cualquier equipo, también el vacío.
           select c.id from ${this.own}.compatibilities c where c.target_count = 0
           union all
           -- Con pares, cubre cuando los del objetivo están todos.
           select c.id from ${this.own}.compatibilities c
             join hits h
               on h.compatibility_id = c.id
              and h.covered = c.target_count
         ) matched
         order by id collate "C"`,
        [
          equipment.map((pair) => pair.attributeId),
          equipment.map((pair) => comparableValue(pair.value)),
        ],
      );

      return this.load(rows.map((row) => row.id));
    });
  }

  /** Los enunciados de esos ids, con su objetivo, en el orden pedido. */
  private async load(
    ids: readonly string[],
  ): Promise<readonly Compatibility[]> {
    if (ids.length === 0) {
      return [];
    }

    const { rows } = await this.session.query<CompatibilityRow>(
      `select ${this.columns} from ${this.own}.compatibilities where id = any($1::text[])`,
      [ids],
    );
    const found = new Map(rows.map((row) => [row.id, row]));
    const targets = await this.targetsOf(ids);

    return ids.flatMap((id) => {
      const row = found.get(id);

      return row === undefined
        ? []
        : [
            new Compatibility({
              id: row.id,
              articleId: row.article_id,
              effect: row.effect,
              target: targets.get(id) ?? [],
            }),
          ];
    });
  }

  /** Los pares del objetivo de cada enunciado, en su orden. */
  private async targetsOf(
    ids: readonly string[],
  ): Promise<Map<string, readonly CompatibilityValue[]>> {
    const { rows } = await this.session.query<TargetRow>(
      `select compatibility_id, attribute_id, value from ${this.own}.compatibility_targets
        where compatibility_id = any($1::text[])
        order by compatibility_id, position`,
      [ids],
    );
    const byCompatibility = groupRows(
      rows,
      (row) => row.compatibility_id,
      (row) => ({ attributeId: row.attribute_id, value: row.value }),
    );

    return byCompatibility;
  }
}
