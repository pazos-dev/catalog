import type Attribute from "../../domain/attribute/attribute.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import Product, {
  type ProductAttributeValue,
} from "../../domain/product/product.js";
import type ProductRepository from "../../domain/product/productRepository.js";
import { CategoryNotFoundError } from "../category/categoryErrors.js";
import { newId } from "../shared/newId.js";
import { normalizeName } from "../shared/normalizeName.js";
import {
  AttributeNotFoundError,
  ProductAlreadyExistsError,
  ProductNotFoundError,
} from "./productErrors.js";
import { type ProductValueInput, validValueInputs } from "./productValues.js";

/** Datos para dar de alta un producto: los valores llegan por nombre de atributo. */
export interface CreateProductInput {
  id?: string;
  name: string;
  /** Id de la categoría: su nombre no es único ni estable. */
  categoryId: string;
  values?: readonly ProductValueInput[];
}

/** Cambios de un producto; lo omitido conserva el valor actual. */
export interface UpdateProductInput {
  name?: string;
  categoryId?: string;
  values?: readonly ProductValueInput[];
}

/**
 * Casos de uso de producto: alta, actualización y baja.
 *
 * La aplicación recibe los valores por **nombre** de atributo y los resuelve a
 * ids: el dominio sigue viendo ids. No crea atributos, a diferencia de la
 * categoría: un nombre desconocido es `ATTRIBUTE_NOT_FOUND`. Validar es del
 * dominio y lo hace una sola vez, en el constructor de `Product`; por eso acá
 * no se repiten las reglas sobre qué declara la categoría, qué valor falta o
 * cuál se repite, y la escritura se difiere hasta que el producto validó.
 */
export default class ProductCommands {
  private readonly _productRepository: ProductRepository;
  private readonly _categoryRepository: CategoryRepository;
  private readonly _attributeRepository: AttributeRepository;

  constructor(
    productRepository: ProductRepository,
    categoryRepository: CategoryRepository,
    attributeRepository: AttributeRepository,
  ) {
    this._productRepository = productRepository;
    this._categoryRepository = categoryRepository;
    this._attributeRepository = attributeRepository;
  }

  async create(input: CreateProductInput): Promise<Product> {
    // Se copia la entrada antes de la primera espera: un llamador no puede
    // cambiarla a mitad del caso de uso.
    const { id: requestedId, name, categoryId, values } = input;
    const id = requestedId === undefined ? newId() : requestedId;
    const category = await this.categoryOf(categoryId);
    const resolved = await this.resolveValues(
      values === undefined ? [] : values,
    );

    // El constructor valida una sola vez: un rechazo no deja nada escrito.
    const product = new Product(id, name, category, resolved);

    await this.ensureIdIsFree(requestedId);

    await this._productRepository.save(product);

    return product;
  }

  async update(id: string, input: UpdateProductInput): Promise<Product> {
    // Mismo copiado que en el alta: la entrada se lee una sola vez, antes de esperar.
    const {
      name: requestedName,
      categoryId: requestedCategoryId,
      values,
    } = input;
    const current = await this.existing(id);
    // Omitido es `undefined`, nunca `null`: lo demás lo juzga el dominio.
    const name = requestedName === undefined ? current.name : requestedName;
    // Sin categoría nueva el producto sigue en la suya; se resuelve igual porque
    // el dominio necesita la categoría para validar los valores. Se revalida
    // contra la categoría actual aunque solo cambie el nombre: si esa categoría
    // sumó un atributo, el renombre falla con `PRODUCT_INVALID` hasta completar
    // los valores (decisión del dueño, `odd/tasks/reescritura-del-motor.md` L22).
    const category = await this.categoryOf(
      requestedCategoryId === undefined
        ? current.categoryId
        : requestedCategoryId,
    );
    // Lo omitido conserva los valores ya resueltos: con valores se lee el puerto.
    const resolved =
      values === undefined
        ? current.attributes
        : await this.resolveValues(values);

    // Instancia nueva: el dominio es inmutable, no hay nada que mutar.
    const product = new Product(current.id, name, category, resolved);

    await this._productRepository.save(product);

    return product;
  }

  async remove(id: string): Promise<void> {
    await this.existing(id);
    await this._productRepository.remove(id);
  }

  /** Devuelve el producto o corta el caso de uso si no existe. */
  private async existing(id: string): Promise<Product> {
    const product = await this._productRepository.findById(id);

    if (product === null) {
      throw new ProductNotFoundError(id);
    }

    return product;
  }

  /**
   * Corta el alta si el id lo pidió el llamador y ya está usado.
   *
   * Corre después del constructor, como en categoría: una entrada inválida falla
   * con el error del dominio sin consultar el repositorio, y un id que generó el
   * motor no puede colisionar, así que no se mira.
   */
  private async ensureIdIsFree(requestedId: string | undefined): Promise<void> {
    if (requestedId === undefined) {
      return;
    }

    if ((await this._productRepository.findById(requestedId)) !== null) {
      throw new ProductAlreadyExistsError(requestedId);
    }
  }

  /**
   * Devuelve la categoría o corta el caso de uso si no existe.
   *
   * Un id que no es texto (`null`, por ejemplo) llega acá sin validarse y el
   * puerto no lo encuentra: se trata como inexistente, igual que en `existing`.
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
   * Reutiliza el atributo que ya existe y no crea ninguno: los atributos son
   * internos al motor. Un nombre que no está es `ATTRIBUTE_NOT_FOUND`.
   */
  private async resolveValues(
    values: readonly ProductValueInput[],
  ): Promise<readonly ProductAttributeValue[]> {
    // Una lista nula no es una lista vacía: se rechaza antes de leer el puerto.
    validValueInputs(values);

    if (values.length === 0) {
      // Sin valores no hay nada que resolver: no se lee el puerto.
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
