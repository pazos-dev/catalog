import type Attribute from "../../domain/attribute/attribute.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Article, {
  type ArticleAttributeValue,
} from "../../domain/article/article.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import { CategoryNotFoundError } from "../category/categoryErrors.js";
import { newId } from "../shared/newId.js";
import { normalizeName } from "../shared/normalizeName.js";
import {
  AttributeNotFoundError,
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
} from "./articleErrors.js";
import { type ArticleValueInput, validValueInputs } from "./articleValues.js";

/** Datos para dar de alta un artículo: los valores llegan por nombre de atributo. */
export interface CreateArticleInput {
  id?: string;
  name: string;
  /** Id de la categoría: su nombre no es único ni estable. */
  categoryId: string;
  values?: readonly ArticleValueInput[];
}

/** Cambios de un artículo; lo omitido conserva el valor actual. */
export interface UpdateArticleInput {
  name?: string;
  categoryId?: string;
  values?: readonly ArticleValueInput[];
}

/**
 * Casos de uso de artículo: alta, actualización y baja.
 *
 * Los valores llegan por nombre de atributo y se resuelven a ids; los atributos
 * son internos al motor y no se crean acá, así que un nombre desconocido es
 * `ATTRIBUTE_NOT_FOUND`. Validar es del dominio y ocurre una sola vez, en el
 * constructor de `Article`: los casos de uso no repiten esas reglas y escriben
 * recién cuando el artículo validó.
 */
export default class ArticleCommands {
  private readonly _articleRepository: ArticleRepository;
  private readonly _categoryRepository: CategoryRepository;
  private readonly _attributeRepository: AttributeRepository;

  constructor(
    articleRepository: ArticleRepository,
    categoryRepository: CategoryRepository,
    attributeRepository: AttributeRepository,
  ) {
    this._articleRepository = articleRepository;
    this._categoryRepository = categoryRepository;
    this._attributeRepository = attributeRepository;
  }

  async create(input: CreateArticleInput): Promise<Article> {
    const { id: requestedId, name, categoryId, values } = input;
    const id = requestedId === undefined ? newId() : requestedId;
    const category = await this.categoryOf(categoryId);
    const resolved = await this.resolveValues(
      values === undefined ? [] : values,
    );

    const article = new Article(id, name, category, resolved);

    await this.ensureIdIsFree(requestedId);

    await this._articleRepository.save(article);

    return article;
  }

  async update(id: string, input: UpdateArticleInput): Promise<Article> {
    const {
      name: requestedName,
      categoryId: requestedCategoryId,
      values,
    } = input;
    const current = await this.existing(id);
    // Omitido es `undefined`, nunca `null`: lo demás lo juzga el dominio.
    const name = requestedName === undefined ? current.name : requestedName;
    // La categoría se revalida aunque solo cambie el nombre: si sumó un atributo,
    // el renombre falla con `ARTICLE_INVALID` hasta completar los valores (L22).
    const category = await this.categoryOf(
      requestedCategoryId === undefined
        ? current.categoryId
        : requestedCategoryId,
    );
    const resolved =
      values === undefined
        ? current.attributes
        : await this.resolveValues(values);

    const article = new Article(current.id, name, category, resolved);

    await this._articleRepository.save(article);

    return article;
  }

  async remove(id: string): Promise<void> {
    await this.existing(id);
    await this._articleRepository.remove(id);
  }

  /** Devuelve el artículo o corta el caso de uso si no existe. */
  private async existing(id: string): Promise<Article> {
    const article = await this._articleRepository.findById(id);

    if (article === null) {
      throw new ArticleNotFoundError(id);
    }

    return article;
  }

  /**
   * Corta el alta si el id lo pidió el llamador y ya está usado.
   *
   * Corre después del constructor para que una entrada inválida falle con el
   * error del dominio sin consultar el repositorio.
   */
  private async ensureIdIsFree(requestedId: string | undefined): Promise<void> {
    if (requestedId === undefined) {
      return;
    }

    if ((await this._articleRepository.findById(requestedId)) !== null) {
      throw new ArticleAlreadyExistsError(requestedId);
    }
  }

  /**
   * Devuelve la categoría o corta el caso de uso si no existe.
   *
   * Un id que no es texto llega sin validarse y el puerto no lo encuentra: se
   * trata como inexistente, igual que en `existing`.
   */
  private async categoryOf(categoryId: string): Promise<Category> {
    const category = await this._categoryRepository.findById(categoryId);

    if (category === null) {
      throw new CategoryNotFoundError(categoryId);
    }

    return category;
  }

  /**
   * Resuelve nombres de atributo a ids con una sola lectura del puerto.
   *
   * Reutiliza el atributo que ya existe y no crea ninguno: un nombre que no
   * está es `ATTRIBUTE_NOT_FOUND`.
   */
  private async resolveValues(
    values: readonly ArticleValueInput[],
  ): Promise<readonly ArticleAttributeValue[]> {
    validValueInputs(values);

    if (values.length === 0) {
      return [];
    }

    // Una sola lectura, indexada en memoria: nunca un findById por atributo.
    const byKey = new Map<string, Attribute>();
    for (const attribute of await this._attributeRepository.findAll()) {
      byKey.set(normalizeName(attribute.name).key, attribute);
    }

    return values.map(({ attribute, value }) => {
      const { value: name, key } = normalizeName(attribute);
      const existing = byKey.get(key);

      if (existing === undefined) {
        throw new AttributeNotFoundError(name);
      }

      return { attributeId: existing.id, value };
    });
  }
}
