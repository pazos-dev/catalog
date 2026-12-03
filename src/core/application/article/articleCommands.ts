import type Attribute from "../../domain/attribute/attribute.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Article, {
  type ArticleAttributeValue,
} from "../../domain/article/article.js";
import type { ArticleVariantData } from "../../domain/article/articleVariant.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import { CategoryNotFoundError } from "../category/categoryErrors.js";
import { newId } from "../shared/newId.js";
import { normalizeName } from "../shared/normalizeName.js";
import {
  AttributeNotFoundError,
  ArticleAlreadyExistsError,
  ArticleNotFoundError,
  SkuAlreadyExistsError,
} from "./articleErrors.js";
import {
  type ArticleValueInput,
  type ArticleVariantInput,
  validValueInputs,
  validVariantInputs,
} from "./articleValues.js";

/** Datos para dar de alta un artículo: los valores llegan por nombre de atributo. */
export interface CreateArticleInput {
  id?: string;
  name: string;
  /** Id de la categoría: su nombre no es único ni estable. */
  categoryId: string;
  /** Valores de los atributos que no crean variante. */
  values?: readonly ArticleValueInput[];
  /** Las presentaciones comerciales; sin ellas el motor arma la variante base. */
  variants?: readonly ArticleVariantInput[];
}

/** Cambios de un artículo; lo omitido conserva el valor actual. */
export interface UpdateArticleInput {
  name?: string;
  categoryId?: string;
  values?: readonly ArticleValueInput[];
  /** Reemplaza el juego completo de variantes. */
  variants?: readonly ArticleVariantInput[];
}

/** Lo que el constructor del artículo necesita, ya resuelto contra los puertos. */
interface ResolvedArticle {
  readonly attributes: readonly Attribute[];
  readonly values: readonly ArticleAttributeValue[];
  readonly variants: readonly ArticleVariantData[];
}

/** Los atributos leídos, indexados por id y por nombre normalizado. */
interface AttributeIndex {
  readonly byId: ReadonlyMap<string, Attribute>;
  readonly byName: ReadonlyMap<string, Attribute>;
}

/**
 * Casos de uso de artículo: alta, actualización y baja.
 *
 * Los valores y los de cada variante llegan por nombre de atributo y se resuelven
 * a ids; los atributos son internos al motor y no se crean acá, así que un nombre
 * desconocido es `ATTRIBUTE_NOT_FOUND`. Validar es del dominio y ocurre una sola
 * vez, en el constructor de `Article`: los casos de uso no repiten esas reglas y
 * escriben recién cuando el artículo validó.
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
    const { id: requestedId, name, categoryId, values, variants } = input;
    const id = requestedId === undefined ? newId() : requestedId;
    const category = await this.categoryOf(categoryId);
    const resolved = await this.resolve(category, name, values, variants, null);

    const article = new Article({
      id,
      name,
      category,
      attributes: resolved.attributes,
      values: resolved.values,
      variants: resolved.variants,
    });

    await this.ensureIdIsFree(requestedId);
    await this.ensureSkusAreFree(article);

    await this._articleRepository.save(article);

    return article;
  }

  async update(id: string, input: UpdateArticleInput): Promise<Article> {
    const {
      name: requestedName,
      categoryId: requestedCategoryId,
      values,
      variants,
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
    const resolved = await this.resolve(
      category,
      name,
      values,
      variants,
      current,
    );

    const article = new Article({
      id: current.id,
      name,
      category,
      attributes: resolved.attributes,
      values: resolved.values,
      variants: resolved.variants,
    });

    await this.ensureSkusAreFree(article);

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
   * Corta el comando si algún sku ya lo tiene otro artículo del catálogo.
   *
   * El propio artículo se excluye: en la actualización sus skus siguen existiendo
   * mientras se reemplaza el juego completo. También corre después del constructor:
   * un artículo inválido no gasta lecturas del repositorio.
   */
  private async ensureSkusAreFree(article: Article): Promise<void> {
    for (const variant of article.variants) {
      const owner = await this._articleRepository.findByVariantSku(variant.sku);

      if (owner !== null && owner.id !== article.id) {
        throw new SkuAlreadyExistsError(variant.sku);
      }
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
   * Resuelve, con una sola lectura del puerto de atributos, las definiciones que
   * la categoría declara, los valores del artículo y los de cada variante.
   *
   * Lo omitido se conserva: `current` es el artículo guardado en la actualización
   * y `null` en el alta. Sin variantes se arma la variante base con el nombre del
   * artículo; si la categoría tiene ejes, esa variante no los completa y el
   * dominio rechaza el artículo: el motor no inventa combinaciones (S19).
   */
  private async resolve(
    category: Category,
    name: string,
    values: readonly ArticleValueInput[] | undefined,
    variants: readonly ArticleVariantInput[] | undefined,
    current: Article | null,
  ): Promise<ResolvedArticle> {
    // La forma se mira antes de cualquier E/S: una lista nula no es una lista vacía.
    if (values !== undefined) {
      validValueInputs(values);
    }

    if (variants !== undefined) {
      validVariantInputs(variants);
    }

    const requestedValues = values === undefined ? [] : values;
    const requestedVariants = variants === undefined ? [] : variants;
    const index = await this.attributeIndex(
      category,
      requestedValues,
      requestedVariants,
    );

    /** Los valores pedidos por nombre, resueltos al id del atributo que existe. */
    const resolveValues = (
      requested: readonly ArticleValueInput[],
    ): ArticleAttributeValue[] =>
      requested.map(({ attribute, value }) => {
        const { value: attributeName, key } = normalizeName(attribute);
        const existing = index.byName.get(key);

        if (existing === undefined) {
          throw new AttributeNotFoundError(attributeName);
        }

        return { attributeId: existing.id, value };
      });

    return {
      attributes: this.declaredAttributes(category, index),
      values:
        values === undefined
          ? (current?.attributes ?? [])
          : resolveValues(requestedValues),
      variants:
        variants === undefined
          ? this.keptVariants(current, name)
          : variants.map((variant) => ({
              id: variant.id === undefined ? newId() : variant.id,
              name: variant.name === undefined ? name : variant.name,
              // El sku generado sale del mismo generador opaco que los ids.
              sku: variant.sku === undefined ? newId() : variant.sku,
              attributes:
                variant.values === undefined
                  ? []
                  : resolveValues(variant.values),
            })),
    };
  }

  /**
   * Lee los atributos una sola vez y los indexa de las dos formas que hacen falta:
   * por id, para las definiciones de la categoría, y por nombre normalizado, para
   * los valores que llegan por nombre.
   */
  private async attributeIndex(
    category: Category,
    values: readonly ArticleValueInput[],
    variants: readonly ArticleVariantInput[],
  ): Promise<AttributeIndex> {
    // Una sola lectura, indexada en memoria: nunca un findById por atributo.
    const stored = this.needsAttributes(category, values, variants)
      ? await this._attributeRepository.findAll()
      : [];
    const byId = new Map<string, Attribute>();
    const byName = new Map<string, Attribute>();

    for (const attribute of stored) {
      byId.set(attribute.id, attribute);
      byName.set(normalizeName(attribute.name).key, attribute);
    }

    return { byId, byName };
  }

  /** Las definiciones de atributo que la categoría declara, en su orden. */
  private declaredAttributes(
    category: Category,
    index: AttributeIndex,
  ): readonly Attribute[] {
    return category.attributeIds.map((attributeId) => {
      const attribute = index.byId.get(attributeId);

      if (attribute === undefined) {
        throw new AttributeNotFoundError(attributeId);
      }

      return attribute;
    });
  }

  /**
   * Indica si hay algo que resolver.
   *
   * Sin definiciones que traer ni nombres que buscar, el comando no lee el puerto.
   */
  private needsAttributes(
    category: Category,
    values: readonly ArticleValueInput[],
    variants: readonly ArticleVariantInput[],
  ): boolean {
    return (
      category.attributeIds.length > 0 ||
      values.length > 0 ||
      variants.some((variant) => (variant.values ?? []).length > 0)
    );
  }

  /**
   * Las variantes que el llamador no tocó.
   *
   * En el alta no hay artículo guardado: el motor arma la variante base con el
   * nombre del artículo. En la actualización se conservan las variantes actuales,
   * con sus ids y sus skus, porque reemplazar el juego es una decisión explícita.
   */
  private keptVariants(
    current: Article | null,
    name: string,
  ): readonly ArticleVariantData[] {
    if (current === null) {
      return [{ id: newId(), name, sku: newId(), attributes: [] }];
    }

    return current.variants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku,
      attributes: variant.attributes,
    }));
  }
}
