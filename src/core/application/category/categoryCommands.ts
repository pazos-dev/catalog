import Attribute from "../../domain/attribute/attribute.js";
import AttributeGuard from "../../domain/attribute/attributeGuard.js";
import type AttributeRepository from "../../domain/attribute/attributeRepository.js";
import Category from "../../domain/category/category.js";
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

/** Nombre ya normalizado: el recortado para guardar y la clave para comparar. */
interface NormalizedName {
  readonly value: string;
  readonly key: string;
}

/**
 * Normaliza un nombre una sola vez y deriva de ese recorte la clave.
 *
 * El índice en memoria y el nombre guardado salen del mismo recorte: no se
 * vuelve a recortar ni a pasar a minúsculas en ningún otro lado.
 */
const normalizeName = (name: string): NormalizedName => {
  const value = name.trim();

  return { value, key: value.toLowerCase() };
};

/** Atributos resueltos: ids para la categoría y los nuevos, todavía sin guardar. */
interface ResolvedAttributes {
  readonly attributeIds: readonly string[];
  readonly created: readonly Attribute[];
}

/**
 * Casos de uso de categoría: alta, actualización y baja.
 *
 * La aplicación recibe nombres y los resuelve a ids: el dominio sigue viendo
 * ids. Validar es del dominio, y lo hace una sola vez: el constructor de
 * `Category` corre sus guards sobre el estado completo. Por eso acá no se
 * repiten esas comprobaciones y las escrituras se difieren hasta que la
 * categoría validó: si algo está mal, no se guarda nada.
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
    // Se copia la entrada antes de la primera espera: un llamador no puede
    // cambiarla a mitad del caso de uso y saltear la comprobación del id.
    const { id: requestedId, name, attributes } = input;
    const id = requestedId === undefined ? newId() : requestedId;
    const resolved = await this.resolveAttributes(
      attributes === undefined ? [] : attributes,
    );

    // El constructor valida una sola vez: un id nulo o en blanco no llega al puerto.
    const category = new Category(id, name, resolved.attributeIds);

    await this.ensureIdIsFree(requestedId);

    return this.persist(category, resolved.created);
  }

  async update(id: string, input: UpdateCategoryInput): Promise<Category> {
    // Mismo copiado que en el alta: la entrada se lee una sola vez, antes de esperar.
    const { name: requestedName, attributes } = input;
    const current = await this.existing(id);
    // Omitido es `undefined`, nunca `null`: lo demás lo juzga el dominio.
    const name = requestedName === undefined ? current.name : requestedName;
    // Lo omitido conserva ids ya resueltos: con nombres se lee el puerto.
    const resolved =
      attributes === undefined
        ? { attributeIds: current.attributeIds, created: [] }
        : await this.resolveAttributes(attributes);

    // Instancia nueva: el dominio es inmutable, no hay nada que mutar.
    const category = new Category(current.id, name, resolved.attributeIds);

    return this.persist(category, resolved.created);
  }

  async remove(id: string): Promise<void> {
    await this.existing(id);
    await this._categoryRepository.remove(id);
  }

  /**
   * Escribe los atributos nuevos y después la categoría, en ese orden.
   *
   * Solo se llama con una categoría ya validada, así que un rechazo del
   * dominio nunca deja escrituras sueltas.
   */
  private async persist(
    category: Category,
    created: readonly Attribute[],
  ): Promise<Category> {
    for (const attribute of created) {
      await this._attributeRepository.save(attribute);
    }

    await this._categoryRepository.save(category);

    return category;
  }

  /**
   * Corta el alta si el id lo pidió el llamador y ya está usado.
   *
   * Corre después del constructor, no antes: una entrada inválida falla con el
   * error del dominio sin consultar el repositorio, así que un id nulo o en
   * blanco nunca llega al puerto y la respuesta no revela si el id existe. Un
   * id que generó el motor no puede colisionar y no se mira.
   */
  private async ensureIdIsFree(requestedId: string | undefined): Promise<void> {
    if (requestedId === undefined) {
      return;
    }

    if ((await this._categoryRepository.findById(requestedId)) !== null) {
      throw new CategoryAlreadyExistsError(requestedId);
    }
  }

  /** Devuelve la categoría o corta el caso de uso si no existe. */
  private async existing(id: string): Promise<Category> {
    const category = await this._categoryRepository.findById(id);

    if (category === null) {
      throw new CategoryNotFoundError(id);
    }

    return category;
  }

  /**
   * Resuelve nombres a ids con una sola lectura del puerto de atributos.
   *
   * Reutiliza el atributo que ya existe y crea el que falta, pero no lo guarda:
   * lo devuelve para que se escriba después de validar la categoría. Los ids
   * vuelven sin repetir y en el orden pedido.
   */
  private async resolveAttributes(
    names: readonly string[],
  ): Promise<ResolvedAttributes> {
    // Una lista nula no es una lista vacía: se rechaza antes de leer el puerto.
    AttributeGuard.validNames(names);

    if (names.length === 0) {
      // Sin nombres no hay nada que resolver: no se lee el puerto.
      return { attributeIds: [], created: [] };
    }

    // Una sola lectura, indexada en memoria: nunca un findById por atributo.
    const existingAttributes = await this._attributeRepository.findAll();
    const byKey = new Map<string, Attribute>();
    for (const attribute of existingAttributes) {
      byKey.set(normalizeName(attribute.name).key, attribute);
    }

    const attributeIds: string[] = [];
    const created: Attribute[] = [];
    // El `Set` deduplica sin recorrer lo ya resuelto y conserva el orden pedido.
    const seen = new Set<string>();

    for (const name of names) {
      const attributeId = this.attributeIdFor(byKey, created, name);

      if (!seen.has(attributeId)) {
        seen.add(attributeId);
        attributeIds.push(attributeId);
      }
    }

    return { attributeIds, created };
  }

  /**
   * Devuelve el id del atributo con ese nombre; si falta, lo crea en memoria.
   *
   * El atributo nuevo queda pendiente en `created` y en el índice: el mismo
   * nombre pedido dos veces crea uno solo.
   */
  private attributeIdFor(
    byKey: Map<string, Attribute>,
    created: Attribute[],
    requestedName: string,
  ): string {
    const { value, key } = normalizeName(requestedName);
    const existing = byKey.get(key);

    if (existing !== undefined) {
      return existing.id;
    }

    // `createsVariant` queda en su valor por defecto: lo decide otra capa.
    const attribute = new Attribute(newId(), value);
    byKey.set(key, attribute);
    created.push(attribute);

    return attribute.id;
  }
}
