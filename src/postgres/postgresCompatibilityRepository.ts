import type { Pool, PoolClient } from "pg";

import {
  CompatibilityAlreadyExistsError,
  CompatibilityNotFoundError,
} from "../core/application/compatibility/compatibilityErrors.js";
import Compatibility, {
  comparableValue,
  type CompatibilityValue,
} from "../core/domain/compatibility/compatibility.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";
import uniqueViolation from "./uniqueViolation.js";
import withinSnapshot from "./withinSnapshot.js";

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
 * La clave de un par: el atributo, el separador de unidad y el valor plegado.
 *
 * Es la misma regla que usa la búsqueda, así que la firma que decide un duplicado
 * y el equipo que decide una coincidencia no pueden discrepar. El separador es
 * `\u001f` y no `\u0000` porque Postgres no acepta bytes nulos en un texto.
 */
const UNIT = "\u001f";

const pairKey = (pair: CompatibilityValue): string =>
  `${pair.attributeId}${UNIT}${comparableValue(pair.value)}`;

/**
 * La firma del hecho completo: artículo, efecto y pares plegados ordenados.
 *
 * El orden no cuenta: el mismo objetivo escrito al revés es el mismo enunciado.
 * Se guarda en una columna `jsonb` con índice único, así que la base también lo
 * rechaza, y una lista no necesita separador que un valor pueda imitar.
 */
const signatureOf = (compatibility: Compatibility): string =>
  JSON.stringify([
    compatibility.articleId,
    compatibility.effect,
    // Conjunto, no lista: el mismo par repetido es el mismo hecho (S11).
    [...new Set(compatibility.target.map(pairKey))].sort(),
  ]);

/**
 * Guarda las compatibilidades en PostgreSQL.
 *
 * La lectura por equipo no recorre el catálogo: la resuelve la base con un
 * `not exists` sobre los pares del objetivo, apoyada en el índice por par. Cubre
 * cuando están todos los pares del objetivo, y el objetivo vacío no tiene ninguno
 * que exigir, así que cubre cualquier equipo.
 *
 * Ese objetivo vacío es lo que hace que la lectura tenga que ir entera en una sola
 * foto (S14): el enunciado y sus pares son dos consultas, y leerlos sueltos devuelve
 * un enunciado cuyo objetivo quedó vacío por una baja concurrente, que cubre
 * cualquier equipo y cambia la decisión de include/exclude. La consulta de ids y la
 * carga van en la misma foto.
 */
export default class PostgresCompatibilityRepository implements CompatibilityRepository {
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
    const equipment = [
      ...new Map(values.map((pair) => [pairKey(pair), pair])).values(),
    ];

    return withinSnapshot(this.pool, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `with equipment as (
           select * from unnest($1::text[], $2::text[])
             as pair (attribute_id, value_folded)
         )
         select c.id from compatibilities c
          where not exists (
            select 1 from compatibility_targets t
             where t.compatibility_id = c.id
               and not exists (
                 select 1 from equipment e
                  where e.attribute_id = t.attribute_id
                    and e.value_folded = t.value_folded
               )
          )
          order by c.id collate "C"`,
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

  async insert(compatibility: Compatibility): Promise<void> {
    const client = await this.pool.connect();

    try {
      await client.query("begin");
      await this.ensureIsDeclarable(client, compatibility);

      await client.query(
        `insert into compatibilities (id, article_id, effect, signature)
         values ($1, $2, $3, $4::jsonb)`,
        [
          compatibility.id,
          compatibility.articleId,
          compatibility.effect,
          signatureOf(compatibility),
        ],
      );
      await this.writeTarget(client, compatibility);

      await client.query("commit");
    } catch (error) {
      await client.query("rollback");
      throw this.translate(error, compatibility);
    } finally {
      client.release();
    }
  }

  async remove(id: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      "delete from compatibilities where id = $1",
      [id],
    );

    if (rowCount === 0) {
      throw new CompatibilityNotFoundError(id);
    }
  }

  async removeByArticleId(articleId: string): Promise<void> {
    // Sin error cuando el artículo no declaró nada: es la limpieza de una baja.
    await this.pool.query("delete from compatibilities where article_id = $1", [
      articleId,
    ]);
  }

  /**
   * Un enunciado no se repite ni pisa un id ya guardado (S11).
   *
   * Se comprueba antes de escribir: un rechazo tiene que dejar la tabla como
   * estaba, con su objetivo y su firma intactos.
   */
  private async ensureIsDeclarable(
    client: PoolClient,
    compatibility: Compatibility,
  ): Promise<void> {
    const { rows } = await client.query<{ id: string }>(
      `select id from compatibilities where id = $1 or signature = $2::jsonb`,
      [compatibility.id, signatureOf(compatibility)],
    );

    if (rows.length > 0) {
      throw new CompatibilityAlreadyExistsError(compatibility.articleId);
    }
  }

  /** Guarda el objetivo con sus pares plegados, en el orden declarado. */
  private async writeTarget(
    client: PoolClient,
    compatibility: Compatibility,
  ): Promise<void> {
    if (compatibility.target.length === 0) {
      return;
    }

    await client.query(
      `insert into compatibility_targets
         (compatibility_id, position, attribute_id, value, value_folded)
       select $1, (position - 1)::int, attribute_id, value, value_folded
         from unnest($2::text[], $3::text[], $4::text[]) with ordinality
           as declared (attribute_id, value, value_folded, position)`,
      [
        compatibility.id,
        compatibility.target.map((pair) => pair.attributeId),
        compatibility.target.map((pair) => pair.value),
        compatibility.target.map((pair) => comparableValue(pair.value)),
      ],
    );
  }

  /** Nombra el rechazo que dejó la violación de la firma única, si fue ésa. */
  private translate(error: unknown, compatibility: Compatibility): unknown {
    const violation = uniqueViolation(error);

    if (
      violation !== null &&
      violation.constraint === "compatibilities_signature_key"
    ) {
      return new CompatibilityAlreadyExistsError(compatibility.articleId);
    }

    return error;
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
    const byCompatibility = new Map<string, CompatibilityValue[]>();

    for (const row of rows) {
      byCompatibility.set(row.compatibility_id, [
        ...(byCompatibility.get(row.compatibility_id) ?? []),
        { attributeId: row.attribute_id, value: row.value },
      ]);
    }

    return byCompatibility;
  }
}
