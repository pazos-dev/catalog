import { createHash } from "node:crypto";

import {
  CompatibilityAlreadyExistsError,
  CompatibilityNotFoundError,
} from "../../core/application/compatibility/compatibilityErrors.js";
import Compatibility, {
  comparableValue,
  type CompatibilityValue,
} from "../../core/domain/compatibility/compatibility.js";
import type CompatibilityRepository from "../../core/domain/compatibility/compatibilityRepository.js";
import { assertSchemaName } from "../createSchema.js";
import type { CatalogSchemas } from "../schemas/index.js";
import type { SqlSession } from "../session.js";
import { PostgresConstraintError, uniqueViolation } from "../shared/index.js";
import PostgresCompatibilityQueries, { pairKey } from "./queries.js";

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
 * Guarda y elimina las compatibilidades en PostgreSQL.
 *
 * La escritura comprueba antes de insertar que el enunciado no se repita ni pise un
 * id guardado (S11); la restricción única sigue estando detrás por si dos
 * escritores empatan.
 *
 * Las escrituras piden la transacción de la sesión: adentro de una unidad de trabajo
 * más grande se unen a la de afuera, y sueltas corren en una propia (S1, S2). Las
 * lecturas —por id, por artículo y por equipo— se delegan a
 * `PostgresCompatibilityQueries`, que las corre enteras en una sola foto (S14). Cada
 * sentencia nombra el esquema de las compatibilidades, así que ninguna depende del
 * `search_path` de la conexión.
 */
export default class PostgresCompatibilityRepository implements CompatibilityRepository {
  private readonly queries: PostgresCompatibilityQueries;
  /** El esquema de las compatibilidades, ya validado como identificador. */
  private readonly own: string;

  constructor(
    private readonly session: SqlSession,
    schemas: CatalogSchemas,
  ) {
    this.own = assertSchemaName(schemas.compatibilities);
    this.queries = new PostgresCompatibilityQueries(session, schemas);
  }

  async findById(id: string): Promise<Compatibility | null> {
    return this.queries.findById(id);
  }

  async findByArticleId(articleId: string): Promise<readonly Compatibility[]> {
    return this.queries.findByArticleId(articleId);
  }

  async findMatching(
    values: readonly CompatibilityValue[],
  ): Promise<readonly Compatibility[]> {
    return this.queries.findMatching(values);
  }

  async insert(compatibility: Compatibility): Promise<void> {
    try {
      await this.session.transaction(async () => {
        await this.ensureIsDeclarable(compatibility);

        const signature = signatureOf(compatibility);

        await this.session.query(
          `insert into ${this.own}.compatibilities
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
        await this.writeTarget(compatibility);
      });
    } catch (error) {
      throw this.translate(error, compatibility);
    }
  }

  async remove(id: string): Promise<void> {
    await this.session.transaction(async () => {
      const { rowCount } = await this.session.query(
        `delete from ${this.own}.compatibilities where id = $1`,
        [id],
      );

      if ((rowCount ?? 0) === 0) {
        throw new CompatibilityNotFoundError(id);
      }
    });
  }

  async removeByArticleId(articleId: string): Promise<void> {
    // Sin error cuando el artículo no declaró nada: es la limpieza de una baja.
    await this.session.transaction(async () => {
      await this.session.query(
        `delete from ${this.own}.compatibilities where article_id = $1`,
        [articleId],
      );
    });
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
    compatibility: Compatibility,
  ): Promise<void> {
    const signature = signatureOf(compatibility);
    const { rows } = await this.session.query<{
      id: string;
      same_signature: boolean;
    }>(
      `select id, signature = $2::jsonb as same_signature
         from ${this.own}.compatibilities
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
  private async writeTarget(compatibility: Compatibility): Promise<void> {
    if (compatibility.target.length === 0) {
      return;
    }

    await this.session.query(
      `insert into ${this.own}.compatibility_targets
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
}
