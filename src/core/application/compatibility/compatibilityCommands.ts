import type ArticleRepository from "../../domain/article/articleRepository.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import Compatibility, {
  type CompatibilityEffect,
  type CompatibilityValue,
} from "../../domain/compatibility/compatibility.js";
import type CompatibilityRepository from "../../domain/compatibility/compatibilityRepository.js";
import { ArticleNotFoundError } from "../article/articleErrors.js";
import { newId } from "../shared/newId.js";
import { CompatibilityAttributeNotFoundError } from "./compatibilityErrors.js";

/** Datos para declarar una compatibilidad: el objetivo vacío significa todos. */
export interface DeclareCompatibilityInput {
  readonly articleId: string;
  readonly effect: CompatibilityEffect;
  /** Los pares que el equipo tiene que cumplir; omitido es "todos" (S4). */
  readonly target?: readonly CompatibilityValue[];
}

/**
 * Casos de uso de compatibilidad: alta y baja de los enunciados (S10).
 *
 * Los enunciados son del artículo y se declaran y se quitan de a uno (S5). El
 * agregado valida una sola vez, en su constructor: por eso acá no se repiten
 * sus guards y el alta lo construye antes de la primera espera, así un
 * enunciado inválido nunca llega a los puertos. Los caminos de alta son de la
 * aplicación (S6): el artículo tiene que existir y cada atributo del objetivo
 * también.
 */
export default class CompatibilityCommands {
  private readonly _compatibilityRepository: CompatibilityRepository;
  private readonly _articleRepository: ArticleRepository;
  private readonly _attributeRepository: AttributeRepository;

  constructor(
    compatibilityRepository: CompatibilityRepository,
    articleRepository: ArticleRepository,
    attributeRepository: AttributeRepository,
  ) {
    this._compatibilityRepository = compatibilityRepository;
    this._articleRepository = articleRepository;
    this._attributeRepository = attributeRepository;
  }

  async declare(input: DeclareCompatibilityInput): Promise<Compatibility> {
    // Se copia la entrada antes de la primera espera: el constructor copia y
    // congela el objetivo, así que nadie lo cambia a mitad del caso de uso.
    const { articleId, effect, target } = input;
    const compatibility = new Compatibility({
      id: newId(),
      articleId,
      effect,
      target: target ?? [],
    });

    await this.ensureArticleExists(articleId);
    await this.ensureAttributesExist(compatibility.target);

    // La unicidad del enunciado la juzga el adaptador en el mismo tick de la
    // escritura (S7): acá no se pre-chequea el duplicado.
    await this._compatibilityRepository.insert(compatibility);

    return compatibility;
  }

  async remove(id: string): Promise<void> {
    // El adaptador es la autoridad sobre la existencia, como en el artículo: no
    // hay chequeo previo, así que no hay ventana entre mirar y borrar (S10).
    await this._compatibilityRepository.remove(id);
  }

  /** Se lleva los enunciados del artículo que se da de baja (S11). */
  async removeForArticle(articleId: string): Promise<void> {
    await this._compatibilityRepository.removeByArticleId(articleId);
  }

  /** Devuelve el artículo o corta el alta si no existe. */
  private async ensureArticleExists(articleId: string): Promise<void> {
    if ((await this._articleRepository.findById(articleId)) === null) {
      throw new ArticleNotFoundError(articleId);
    }
  }

  /**
   * Corta el alta si algún atributo del objetivo no existe.
   *
   * Un objetivo vacío no pide ningún atributo: no se lee el puerto. Con pares,
   * una sola lectura los resuelve todos, nunca un `findById` por par.
   */
  private async ensureAttributesExist(
    target: readonly CompatibilityValue[],
  ): Promise<void> {
    if (target.length === 0) {
      return;
    }

    const known = new Set(
      (await this._attributeRepository.findAll()).map(
        (attribute) => attribute.id,
      ),
    );

    for (const pair of target) {
      if (!known.has(pair.attributeId)) {
        throw new CompatibilityAttributeNotFoundError(pair.attributeId);
      }
    }
  }
}
