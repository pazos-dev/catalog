import type { Pool, PoolClient } from "pg";

import Compatibility, {
  comparableValue,
  type CompatibilityValue,
} from "../../core/domain/compatibility/compatibility.js";
import { groupRows, withinSnapshot } from "../shared/index.js";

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

const COLUMNS = "id, article_id, effect";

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
 */
export default class PostgresCompatibilityQueries {
  constructor(private readonly pool: Pool) {}

  async findById(id: string): Promise<Compatibility | null> {
    return withinSnapshot(this.pool, async (client) => {
      const found = await this.load(client, [id]);

      return found[0] ?? null;
    });
  }

  async findByArticleId(articleId: string): Promise<readonly Compatibility[]> {
    return withinSnapshot(this.pool, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `select id from compatibilities
          where article_id = $1
          order by declared_at, id collate "C"`,
        [articleId],
      );

      return this.load(
        client,
        rows.map((row) => row.id),
      );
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

    return withinSnapshot(this.pool, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `with equipment as (
           select * from unnest($1::text[], $2::text[])
             as pair (attribute_id, value_folded)
         ), hits as (
           select t.compatibility_id, count(*)::int as covered
             from compatibility_targets t
             join equipment e
               on e.attribute_id = t.attribute_id
              and e.value_folded = t.value_folded
            group by t.compatibility_id
         )
         select id from (
           -- El objetivo vacío cubre cualquier equipo, también el vacío.
           select c.id from compatibilities c where c.target_count = 0
           union all
           -- Con pares, cubre cuando los del objetivo están todos.
           select c.id from compatibilities c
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

      return this.load(
        client,
        rows.map((row) => row.id),
      );
    });
  }

  /** Los enunciados de esos ids, con su objetivo, en el orden pedido. */
  private async load(
    client: PoolClient,
    ids: readonly string[],
  ): Promise<readonly Compatibility[]> {
    if (ids.length === 0) {
      return [];
    }

    const { rows } = await client.query<CompatibilityRow>(
      `select ${COLUMNS} from compatibilities where id = any($1::text[])`,
      [ids],
    );
    const found = new Map(rows.map((row) => [row.id, row]));
    const targets = await this.targetsOf(client, ids);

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
    client: PoolClient,
    ids: readonly string[],
  ): Promise<Map<string, readonly CompatibilityValue[]>> {
    const { rows } = await client.query<TargetRow>(
      `select compatibility_id, attribute_id, value from compatibility_targets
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
