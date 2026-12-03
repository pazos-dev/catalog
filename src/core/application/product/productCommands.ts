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
 * Los valores llegan por nombre de atributo y se resuelven a ids; los atributos
 * son internos al motor y no se crean acá, así que un nombre desconocido es
 * `ATTRIBUTE_NOT_FOUND`. Validar es del dominio y ocurre una sola vez, en el
 * constructor de `Product`: los casos de uso no repiten esas reglas y escriben
 * recién cuando el producto validó.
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
    const { id: requestedId, name, categoryId, values } = input;
    const id = requestedId === undefined ? newId() : requestedId;
    const category = await this.categoryOf(categoryId);
    const resolved = await this.resolveValues(
      values === undefined ? [] : values,
    );

    const product = new Product(id, name, category, resolved);

    await this.ensureIdIsFree(requestedId);

    await this._productRepository.save(product);

    return product;
  }

  async update(id: string, input: UpdateProductInput): Promise<Product> {
    const {
      name: requestedName,
      categoryId: requestedCategoryId,
      values,
    } = input;
    const current = await this.existing(id);
    // Omitido es `undefined`, nunca `null`: lo demás lo juzga el dominio.
    const name = requestedName === undefined ? current.name : requestedName;
    // La categoría se revalida aunque solo cambie el nombre: si sumó un atributo,
    // el renombre falla con `PRODUCT_INVALID` hasta completar los valores (L22).
    const category = await this.categoryOf(
      requestedCategoryId === undefined
        ? current.categoryId
        : requestedCategoryId,
    );
    const resolved =
      values === undefined
        ? current.attributes
        : await this.resolveValues(values);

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
   * Corre después del constructor para que una entrada inválida falle con el
   * error del dominio sin consultar el repositorio.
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
    values: readonly ProductValueInput[],
  ): Promise<readonly ProductAttributeValue[]> {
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
