import { createHash } from "node:crypto";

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
import groupRows from "./groupRows.js";
import { PostgresConstraintError } from "./postgresErrors.js";
import uniqueViolation from "./uniqueViolation.js";
import withinSnapshot from "./withinSnapshot.js";
import withinTransaction from "./withinTransaction.js";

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
 */
const pairKey = (pair: CompatibilityValue): string =>
  JSON.stringify([pair.attributeId, comparableValue(pair.value)]);

/**
 * La firma del hecho completo: artículo, efecto y pares plegados ordenados.
 *
 * El orden no cuenta: el mismo objetivo escrito al revés es el mismo enunciado.
 * Se guarda en una columna `jsonb`, así que una lista no necesita separador que un
 * valor pueda imitar; lo que se indexa es su resumen, porque el `jsonb` entero no
 * entra en el techo del btree (S15).
 */
const signatureOf = (compatibility: Compatibility): string =>
  JSON.stringify([
    compatibility.articleId,
    compatibility.effect,
    // Conjunto, no lista: el mismo par repetido es el mismo hecho (S11).
    [...new Set(compatibility.target.map(pairKey))].sort(),
  ]);

/**
 * El resumen de tamaño fijo que lleva el índice único.
 *
 * Un `sha256` de la firma canónica: dos enunciados iguales dan el mismo resumen y
 * el almacén los rechaza sin mirar el tamaño del objetivo.
 */
const hashOf = (signature: string): string =>
  createHash("sha256").update(signature).digest("hex");

/**
 * Guarda las compatibilidades en PostgreSQL.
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

  async insert(compatibility: Compatibility): Promise<void> {
    await withinTransaction(
      this.pool,
      async (client) => {
        await this.ensureIsDeclarable(client, compatibility);

        const signature = signatureOf(compatibility);

        await client.query(
          `insert into compatibilities
           (id, article_id, effect, signature, signature_hash, target_count)
         values ($1, $2, $3, $4::jsonb, $5, $6)`,
          [
            compatibility.id,
            compatibility.articleId,
            compatibility.effect,
            signature,
            hashOf(signature),
            // El enunciado es inmutable: cuántos pares exige no cambia después.
            compatibility.target.length,
          ],
        );
        await this.writeTarget(client, compatibility);
      },
      async (error) => this.translate(error, compatibility),
    );
  }

  async remove(id: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      "delete from compatibilities where id = $1",
      [id],
    );

    if ((rowCount ?? 0) === 0) {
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
   * estaba, con su objetivo y su firma intactos. La consulta entra por el resumen
   * y compara la firma completa, así que un choque de resumen no inventa un
   * duplicado ni deja pasar el de verdad.
   */
  private async ensureIsDeclarable(
    client: PoolClient,
    compatibility: Compatibility,
  ): Promise<void> {
    const signature = signatureOf(compatibility);
    const { rows } = await client.query<{
      id: string;
      same_signature: boolean;
    }>(
      `select id, signature = $2::jsonb as same_signature
         from compatibilities
        where id = $1 or signature_hash = $3`,
      [compatibility.id, signature, hashOf(signature)],
    );

    if (rows.some((row) => row.id === compatibility.id || row.same_signature)) {
      throw new CompatibilityAlreadyExistsError(compatibility.articleId);
    }

    // Resumen repetido con firmas distintas: el índice no lo aceptaría y el
    // agregado no ve nada duplicado, así que es una falla del almacén (S18).
    if (rows.length > 0) {
      throw new PostgresConstraintError(
        `el resumen de la firma del enunciado ${compatibility.id} choca con otro enunciado: ` +
          `no se puede guardar sin cambiar el resumen`,
      );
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

  /** Nombra el rechazo que dejó la violación del resumen único, si fue ésa. */
  private translate(error: unknown, compatibility: Compatibility): unknown {
    const violation = uniqueViolation(error);

    // La firma o el id: dos altas simultáneas del mismo enunciado pueden perder
    // por cualquiera de las dos claves, y las dos son el mismo duplicado. El error
    // del driver queda como causa, así que el rechazo no pierde el original (S18).
    if (
      violation !== null &&
      (violation.constraint === "compatibilities_signature_hash_key" ||
        violation.constraint === "compatibilities_pkey")
    ) {
      return new CompatibilityAlreadyExistsError(compatibility.articleId, {
        cause: error,
      });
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
    const byCompatibility = groupRows(
      rows,
      (row) => row.compatibility_id,
      (row) => ({ attributeId: row.attribute_id, value: row.value }),
    );

    return byCompatibility;
  }
}
