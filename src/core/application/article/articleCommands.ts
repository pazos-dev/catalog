import type Attribute from "../../domain/attribute/attribute.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Article, {
  type ArticleAttributeValue,
} from "../../domain/article/article.js";
import type ArticleVariant from "../../domain/article/articleVariant.js";
import type { ArticleVariantData } from "../../domain/article/articleVariant.js";
import type ArticleRepository from "../../domain/article/articleRepository.js";
import { CategoryNotFoundError } from "../category/categoryErrors.js";
import { newId } from "../shared/newId.js";
import { normalizeName } from "../shared/normalizeName.js";
import {
  ArticleAlreadyExistsError,
  ArticleStaleError,
  AttributeNotFoundError,
  ArticleNotFoundError,
  VariantNotFoundError,
} from "./articleErrors.js";
import {
  copyInformedInput,
  type InformedInput,
  representsAppliedUpdate,
  representsSameRequest,
} from "./articleIdempotency.js";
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
  /**
   * Fija el juego resultante de variantes: las guardadas que no se informan se
   * quitan. Una variante con `id` es la que ya existe y conserva su identidad;
   * sin `id` es nueva (S20, L34).
   */
  variants?: readonly ArticleVariantInput[];
}

/** Lo que el que escribe exige del artículo guardado (S4). */
export interface UpdateArticleExpectation {
  readonly expectedRevision: number;
}

/** Resuelve los valores pedidos por nombre al id del atributo que existe. */
type ResolveValues = (
  requested: readonly ArticleValueInput[],
) => ArticleAttributeValue[];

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
 *
 * El alta con id explícito es idempotente por contenido: un reintento idéntico
 * devuelve el artículo guardado sin escribir, y solo un contenido distinto es
 * `ARTICLE_ALREADY_EXISTS` (S23).
 *
 * La actualización exige la revisión que el escritor leyó del almacén: una foto
 * vieja es `ARTICLE_STALE` y no escribe nada (S4). Un reintento de la misma
 * actualización no es un conflicto: se reconoce por contenido y devuelve lo
 * guardado sin escribir (S5).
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
    // La entrada informada se copia antes de la primera espera: `resolve` y el
    // predicado de idempotencia corren después de dos `await` y no pueden leer
    // los objetos del llamador, que sigue vivo y puede mutarlos (S23).
    const informed = copyInformedInput({ values, variants });
    const category = await this.categoryOf(categoryId);
    const resolved = await this.resolve(
      category,
      name,
      informed.values,
      informed.variants,
      null,
    );

    const article = new Article({
      id,
      name,
      category,
      attributes: resolved.attributes,
      values: resolved.values,
      variants: resolved.variants,
    });

    // Sin id no hay reintento que reconocer: cada llamada es un artículo nuevo.
    const stored =
      requestedId === undefined
        ? null
        : await this._articleRepository.findById(requestedId);

    if (stored === null) {
      // Un id tomado por un alta simultánea lo rechaza el adaptador, que chequea
      // y escribe en el mismo tick (S22).
      await this._articleRepository.insert(article);

      return article;
    }

    // Reintento del mismo alta: lo guardado manda y no se escribe nada (S23).
    // La lectura y la escritura quedan en llamadas distintas a propósito: la
    // garantía dura la sigue dando `insert`, y la idempotencia cubre reintentos,
    // no arribos simultáneos.
    if (representsSameRequest(stored, article, informed.variants ?? [])) {
      return stored;
    }

    // El id está tomado y el contenido difiere: el alta es un conflicto real.
    throw new ArticleAlreadyExistsError(article.id);
  }

  async update(
    id: string,
    input: UpdateArticleInput,
    expectation: UpdateArticleExpectation,
  ): Promise<Article> {
    const { values, variants } = input;
    // La entrada informada se copia antes de la primera espera, igual que en el
    // alta: `resolve` corre después de dos `await` y no puede leer los objetos
    // del llamador, que sigue vivo y puede mutarlos (S23).
    const informed = copyInformedInput({ values, variants });
    const current = await this.existing(id);
    // El candidato se arma y se valida antes de tocar el almacén: lo inválido
    // nunca llega al adaptador.
    const article = await this.updated(current, input, informed);

    // La revisión esperada viaja al adaptador, que chequea y escribe en el mismo
    // tick: una foto vieja no escribe nada (S4).
    try {
      await this._articleRepository.update(
        article,
        expectation.expectedRevision,
      );
    } catch (error) {
      if (!(error instanceof ArticleStaleError)) {
        throw error;
      }

      return this.appliedOrConflict(id, input, informed, error);
    }

    return article;
  }

  /**
   * Devuelve el artículo cuando la actualización ya estaba aplicada, o el rechazo.
   *
   * Con la revisión vencida no se sabe si otro escritor cambió el artículo o si
   * esta misma actualización se guardó y se perdió la respuesta. Se relee el
   * estado y se reconstruye el candidato **desde esa foto** con la misma entrada:
   * si coincide con lo guardado, la actualización ya está aplicada y se devuelve
   * sin escribir. Un candidato distinto es un conflicto real y el rechazo original
   * sigue en pie (S5, L7).
   */
  private async appliedOrConflict(
    id: string,
    input: UpdateArticleInput,
    informed: InformedInput,
    stale: ArticleStaleError,
  ): Promise<Article> {
    const state = await this._articleRepository.stateOf(id);

    if (state === null) {
      throw new ArticleNotFoundError(id);
    }

    const candidate = await this.rebuiltOrNull(state.article, input, informed);

    if (
      candidate === null ||
      !representsAppliedUpdate(
        state.article,
        candidate,
        informed.variants ?? [],
      )
    ) {
      throw stale;
    }

    return state.article;
  }

  /**
   * El candidato reconstruido desde lo guardado, o `null` si esa foto no lo admite.
   *
   * Lo que la foto vieja aceptaba puede no existir en la nueva —la variante que se
   * movía, la categoría o un atributo—: la reconstrucción revienta y la
   * actualización no está aplicada, así que el caso de uso conserva el rechazo de
   * la revisión en vez de reportar el error del contenido.
   */
  private async rebuiltOrNull(
    current: Article,
    input: UpdateArticleInput,
    informed: InformedInput,
  ): Promise<Article | null> {
    try {
      return await this.updated(current, input, informed);
    } catch {
      return null;
    }
  }

  /**
   * Arma el artículo que resulta de aplicar la entrada sobre el guardado.
   *
   * Es el mismo armado en la primera escritura y en el reintento: el candidato
   * del reintento se reconstruye desde la foto nueva, no desde la vieja que trajo
   * la entrada; el `update` es parcial, así que lo omitido conserva lo guardado
   * (S5, L7).
   */
  private async updated(
    current: Article,
    input: UpdateArticleInput,
    informed: InformedInput,
  ): Promise<Article> {
    const { name: requestedName, categoryId: requestedCategoryId } = input;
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
      informed.values,
      informed.variants,
      current,
    );

    return new Article({
      id: current.id,
      name,
      category,
      attributes: resolved.attributes,
      values: resolved.values,
      variants: resolved.variants,
    });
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
   * y `null` en el alta. Las variantes informadas se resuelven una por una: la
   * que trae `id` es la guardada y conserva su identidad (L34). Sin variantes se
   * arma la variante base con el nombre del artículo; si la categoría tiene ejes,
   * esa variante no los completa y el dominio rechaza el artículo: el motor no
   * inventa combinaciones (S19).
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
    const resolveValues: ResolveValues = (requested) =>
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
          : variants.map((variant) =>
              this.resolvedVariant(current, name, variant, resolveValues),
            ),
    };
  }

  /**
   * Una variante informada, con su identidad ya resuelta.
   *
   * En el alta (`current` es `null`) el motor completa lo que falta: id, nombre
   * y sku (S19). En la actualización el `id` informado nombra la variante que ya
   * existe y es la que se mueve: conserva su id, su nombre, su sku y sus valores
   * salvo lo que se informe (S20, L34).
   */
  private resolvedVariant(
    current: Article | null,
    name: string,
    variant: ArticleVariantInput,
    resolveValues: ResolveValues,
  ): ArticleVariantData {
    const stored = this.storedVariant(current, variant.id);

    return {
      id: stored?.id ?? variant.id ?? newId(),
      name: variant.name ?? stored?.name ?? name,
      // El sku generado sale del mismo generador opaco que los ids.
      sku: variant.sku ?? stored?.sku ?? newId(),
      attributes:
        variant.values === undefined
          ? (stored?.attributes ?? [])
          : resolveValues(variant.values),
    };
  }

  /**
   * La variante guardada con ese id, o `null` si la informada es nueva.
   *
   * Un id que el artículo no tiene no es una variante nueva: es un error del
   * llamador, porque la actualización mueve la que existe y no inventa
   * identidades (L34). En el alta no hay artículo contra el que comparar.
   */
  private storedVariant(
    current: Article | null,
    id: string | undefined,
  ): ArticleVariant | null {
    if (id === undefined || current === null) {
      return null;
    }

    const found = current.variants.find((variant) => variant.id === id);

    if (found === undefined) {
      throw new VariantNotFoundError(current.id, id);
    }

    return found;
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
