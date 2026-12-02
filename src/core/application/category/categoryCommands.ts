import Attribute from "../../domain/attribute/attribute.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import Category from "../../domain/category/category.js";
import CategoryGuard from "../../domain/category/categoryGuard.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import { newId } from "../shared/newId.js";
import {
  CategoryAlreadyExistsError,
  CategoryNotFoundError,
} from "./categoryErrors.js";

/** Datos para dar de alta una categoría: `attributes` son nombres, no ids. */
export interface CreateCategoryInput {
  id?: string;
  name: string;
  attributes?: readonly string[];
}

/** Cambios de una categoría; lo omitido conserva el valor actual. */
export interface UpdateCategoryInput {
  name?: string;
  attributes?: readonly string[];
}

/**
 * El nombre de un atributo se compara sin espacios de borde y sin mayúsculas.
 *
 * Es la misma normalización que usa el índice en memoria del caso de uso.
 */
const normalizeName = (name: string): string => name.trim().toLowerCase();

/**
 * Casos de uso de categoría: alta, actualización y baja.
 *
 * La aplicación recibe nombres y los resuelve a ids: el dominio sigue viendo
 * ids y validando sus invariantes. Sin consultas: enumerar y paginar son otro
 * puerto.
 */
export default class CategoryCommands {
  private readonly _categoryRepository: CategoryRepository;
  private readonly _attributeRepository: AttributeRepository;

  constructor(
    categoryRepository: CategoryRepository,
    attributeRepository: AttributeRepository,
  ) {
    this._categoryRepository = categoryRepository;
    this._attributeRepository = attributeRepository;
  }

  async create(input: CreateCategoryInput): Promise<Category> {
    // Primero lo puro y local: un nombre en blanco no toca ningún repositorio.
    CategoryGuard.validName(input.name);
    if (input.id !== undefined) {
      CategoryGuard.validId(input.id);
    }

    const id = input.id ?? newId();

    // El id repetido corta antes de crear atributos: solo se mira si vino.
    if (input.id !== undefined) {
      await this.ensureIdIsFree(id);
    }

    // Después resolver o crear los atributos, y recién entonces la categoría.
    const attributeIds = await this.resolveAttributes(input.attributes ?? []);

    const category = new Category(id, input.name, attributeIds);

    await this._categoryRepository.save(category);
    return category;
  }

  async update(id: string, input: UpdateCategoryInput): Promise<Category> {
    const current = await this.existing(id);

    if (input.name !== undefined) {
      CategoryGuard.validName(input.name);
    }

    // Lo omitido conserva ids ya resueltos: solo se lee el puerto con nombres.
    const attributeIds =
      input.attributes === undefined
        ? current.attributeIds
        : await this.resolveAttributes(input.attributes);

    // Instancia nueva: el dominio es inmutable, no hay nada que mutar.
    const category = new Category(
      current.id,
      input.name ?? current.name,
      attributeIds,
    );

    await this._categoryRepository.save(category);
    return category;
  }

  async remove(id: string): Promise<void> {
    await this.existing(id);
    await this._categoryRepository.remove(id);
  }

  /** Devuelve la categoría o corta el caso de uso si no existe. */
  private async existing(id: string): Promise<Category> {
    const category = await this._categoryRepository.findById(id);

    if (category === null) {
      throw new CategoryNotFoundError(id);
    }

    return category;
  }

  /** El alta de un id repetido no llega a escribir. */
  private async ensureIdIsFree(id: string): Promise<void> {
    if ((await this._categoryRepository.findById(id)) !== null) {
      throw new CategoryAlreadyExistsError(id);
    }
  }

  /**
   * Resuelve nombres a ids con una sola lectura del puerto de atributos.
   *
   * Reutiliza el atributo que ya existe y crea el que falta antes que la
   * categoría. Los ids vuelven sin repetir y en el orden pedido.
   */
  private async resolveAttributes(
    names: readonly string[],
  ): Promise<readonly string[]> {
    if (names.length === 0) {
      // Sin nombres no hay nada que resolver: no se lee el puerto.
      return [];
    }

    // Una sola lectura, indexada en memoria: nunca un findById por atributo.
    const existingAttributes = await this._attributeRepository.findAll();
    const byName = new Map<string, Attribute>();
    for (const attribute of existingAttributes) {
      byName.set(normalizeName(attribute.name), attribute);
    }

    const attributeIds: string[] = [];
    // El `Set` deduplica sin recorrer lo ya resuelto y conserva el orden pedido.
    const seen = new Set<string>();
    for (const name of names) {
      const attributeId = await this.attributeIdFor(byName, name);
      if (!seen.has(attributeId)) {
        seen.add(attributeId);
        attributeIds.push(attributeId);
      }
    }

    return attributeIds;
  }

  /** Devuelve el id del atributo con ese nombre, creándolo si no existe. */
  private async attributeIdFor(
    byName: Map<string, Attribute>,
    requestedName: string,
  ): Promise<string> {
    // Una sola pasada: el nombre recortado y su clave salen del mismo recorte.
    const name = requestedName.trim();
    const key = name.toLowerCase();
    const existing = byName.get(key);

    if (existing !== undefined) {
      return existing.id;
    }

    // `createsVariant` queda en su valor por defecto: lo decide otra capa.
    const attribute = new Attribute(newId(), name);
    await this._attributeRepository.save(attribute);
    // Índice al día: el mismo nombre pedido dos veces crea un solo atributo.
    byName.set(key, attribute);

    return attribute.id;
  }
}
