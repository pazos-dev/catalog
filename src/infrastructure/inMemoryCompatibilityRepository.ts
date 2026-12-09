// Igual que el adaptador de artículo: importa los errores de la capa de aplicación
// para poder lanzarlos, porque el puerto nombra los rechazos por `code`.
import {
  CompatibilityAlreadyExistsError,
  CompatibilityNotFoundError,
} from "../core/application/compatibility/compatibilityErrors.js";
import {
  comparableValue,
  type CompatibilityValue,
} from "../core/domain/compatibility/compatibility.js";
import type Compatibility from "../core/domain/compatibility/compatibility.js";
import type CompatibilityRepository from "../core/domain/compatibility/compatibilityRepository.js";

/**
 * Clave del índice por par: el atributo, un separador y el valor plegado.
 *
 * Se pliega con la misma regla que el objetivo y el equipo: `" Samsung "` y
 * `"samsúng"` caen en la misma clave.
 */
const pairKey = (pair: CompatibilityValue): string =>
  `${pair.attributeId}\u0000${comparableValue(pair.value)}`;

/**
 * Firma del hecho completo: artículo, efecto y conjunto de pares plegados.
 *
 * Los pares se ordenan antes de unirse, así que el mismo objetivo escrito en
 * otro orden o con otro plegado produce la misma firma: es un duplicado (S7).
 */
const signature = (compatibility: Compatibility): string =>
  [
    compatibility.articleId,
    compatibility.effect,
    compatibility.target.map(pairKey).sort().join("\u0001"),
  ].join("\u0000");

/** Orden por id: la búsqueda devuelve siempre el mismo orden, no el de alta. */
const byId = (left: Compatibility, right: Compatibility): number => {
  if (left.id === right.id) {
    return 0;
  }

  return left.id < right.id ? -1 : 1;
};

/**
 * Guarda las compatibilidades en memoria: sirve para probar el motor sin base.
 *
 * Cada lectura tiene su índice, así que ninguna recorre todo el catálogo: el
 * artículo por `byArticle`, la coincidencia por `byPair` y el objetivo vacío
 * por `everyEquipment`, que coincide con cualquier equipo y siempre suma.
 */
export default class InMemoryCompatibilityRepository implements CompatibilityRepository {
  private readonly stored = new Map<string, Compatibility>();
  /** Índice `artículo → ids`, en orden de alta. */
  private readonly byArticle = new Map<string, string[]>();
  /** Índice `par → ids`: solo compiten los enunciados con un par del equipo. */
  private readonly byPair = new Map<string, Set<string>>();
  /** Índice `firma → id`: el equivalente en memoria de la restricción única (S7). */
  private readonly signatureOwner = new Map<string, string>();
  /** Objetivo vacío: no tiene pares que buscar y cubre cualquier equipo (S4). */
  private readonly everyEquipment = new Set<string>();

  async findById(id: string): Promise<Compatibility | null> {
    return this.stored.get(id) ?? null;
  }

  async findByArticleId(articleId: string): Promise<readonly Compatibility[]> {
    const statements: Compatibility[] = [];

    for (const id of this.byArticle.get(articleId) ?? []) {
      const compatibility = this.stored.get(id);

      // Un id sin enunciado no se inventa: la lectura devuelve solo lo que hay.
      if (compatibility !== undefined) {
        statements.push(compatibility);
      }
    }

    return statements;
  }

  async findMatching(
    values: readonly CompatibilityValue[],
  ): Promise<readonly Compatibility[]> {
    // Cada enunciado arranca con cero pares cubiertos: los del objetivo vacío.
    const counts = new Map<string, number>();

    for (const id of this.everyEquipment) {
      counts.set(id, 0);
    }

    // Se recorre el equipo por clave: un par repetido no cuenta dos veces.
    for (const key of new Set(values.map(pairKey))) {
      for (const id of this.byPair.get(key) ?? []) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }

    const matches: Compatibility[] = [];

    for (const [id, covered] of counts) {
      const compatibility = this.stored.get(id);

      // Cubre cuando están todos los pares del objetivo, ni uno menos (S8).
      if (
        compatibility !== undefined &&
        covered === compatibility.specificity
      ) {
        matches.push(compatibility);
      }
    }

    return matches.sort(byId);
  }

  async insert(compatibility: Compatibility): Promise<void> {
    // El chequeo y la escritura corren en el mismo tick: sin `await` en el
    // medio, dos altas concurrentes del mismo enunciado no pueden pasar las
    // dos (S7).
    this.ensureIsDeclarable(compatibility);
    this.index(compatibility);
  }

  async remove(id: string): Promise<void> {
    const compatibility = this.stored.get(id);

    if (compatibility === undefined) {
      throw new CompatibilityNotFoundError(id);
    }

    this.unindex(compatibility);
  }

  async removeByArticleId(articleId: string): Promise<void> {
    // Copia: desindexar toca la lista del artículo que se está recorriendo.
    for (const id of [...(this.byArticle.get(articleId) ?? [])]) {
      const compatibility = this.stored.get(id);

      // Un id suelto no corta la baja: esto es la limpieza de una baja (S11).
      if (compatibility !== undefined) {
        this.unindex(compatibility);
      }
    }

    this.byArticle.delete(articleId);
  }

  /**
   * El enunciado no puede repetirse ni pisar un id ya guardado.
   *
   * Se comprueba antes de tocar un solo índice, porque un rechazo tiene que
   * dejar el adaptador como estaba: ni el enunciado guardado ni los índices de
   * otro. Un id ya guardado solo puede ser el mismo enunciado que vuelve, así
   * que también es un duplicado.
   */
  private ensureIsDeclarable(compatibility: Compatibility): void {
    const owner = this.signatureOwner.get(signature(compatibility));

    if (owner !== undefined || this.stored.has(compatibility.id)) {
      throw new CompatibilityAlreadyExistsError(compatibility.articleId);
    }
  }

  /** Escribe el enunciado y lo suma a los cuatro índices. */
  private index(compatibility: Compatibility): void {
    const { id, articleId } = compatibility;

    this.stored.set(id, compatibility);
    this.signatureOwner.set(signature(compatibility), id);
    this.idsOfArticle(articleId).push(id);

    for (const pair of compatibility.target) {
      this.idsWithPair(pairKey(pair)).add(id);
    }

    // El objetivo vacío no tiene pares: su único índice es el de los "todos".
    if (compatibility.target.length === 0) {
      this.everyEquipment.add(id);
    }
  }

  /** Deshace la escritura: suelta los índices y borra el enunciado. */
  private unindex(compatibility: Compatibility): void {
    const { id, articleId } = compatibility;

    this.stored.delete(id);
    this.signatureOwner.delete(signature(compatibility));
    this.everyEquipment.delete(id);
    this.releasePairs(compatibility);
    this.releaseFromArticle(articleId, id);
  }

  /** Los ids del artículo, creando su lista si es el primero. */
  private idsOfArticle(articleId: string): string[] {
    const ids = this.byArticle.get(articleId);

    if (ids !== undefined) {
      return ids;
    }

    const created: string[] = [];
    this.byArticle.set(articleId, created);

    return created;
  }

  /** Los ids del par, creando su conjunto si es el primero. */
  private idsWithPair(key: string): Set<string> {
    const ids = this.byPair.get(key);

    if (ids !== undefined) {
      return ids;
    }

    const created = new Set<string>();
    this.byPair.set(key, created);

    return created;
  }

  /** Suelta el id de cada conjunto de pares y olvida los que quedaron vacíos. */
  private releasePairs(compatibility: Compatibility): void {
    for (const pair of compatibility.target) {
      const key = pairKey(pair);
      const ids = this.byPair.get(key);

      if (ids === undefined) {
        continue;
      }

      ids.delete(compatibility.id);

      // Un conjunto vacío solo costaría trabajo en la próxima búsqueda.
      if (ids.size === 0) {
        this.byPair.delete(key);
      }
    }
  }

  /** Saca el id de la lista del artículo, y olvida la lista si quedó vacía. */
  private releaseFromArticle(articleId: string, id: string): void {
    const ids = this.byArticle.get(articleId);

    if (ids === undefined) {
      return;
    }

    const kept = ids.filter((each) => each !== id);

    if (kept.length === 0) {
      this.byArticle.delete(articleId);
      return;
    }

    this.byArticle.set(articleId, kept);
  }
}
