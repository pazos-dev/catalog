import type Category from "../../domain/category/category.js";
import type CategoryRepository from "../../domain/category/categoryRepository.js";
import { InvalidPageError } from "./categoryErrors.js";

/** Página pedida por el llamador: las dos partes son opcionales. */
export interface CategorySearchPage {
  readonly offset?: number;
  readonly limit?: number;
}

/** Pedido de lectura: qué buscar y qué ventana traer. */
export interface CategorySearchInput {
  readonly text?: string;
  readonly page?: CategorySearchPage;
}

/** Lectura resuelta: la ventana devuelta y el total del mismo filtro. */
export interface CategorySearchResult {
  readonly items: readonly Category[];
  readonly total: number;
  readonly offset: number;
  readonly limit: number;
}

/** Ventana ya validada: el adaptador solo la corta, no la decide. */
interface ResolvedPage {
  readonly offset: number;
  readonly limit: number;
}

const DEFAULT_LIMIT = 20;
const MIN_LIMIT = 1;
const MAX_LIMIT = 100;
const DEFAULT_OFFSET = 0;

/** Extremo de página a resolver: el pedido con su valor por defecto y su rango. */
interface PageBound {
  readonly requested: number | undefined;
  readonly fallback: number;
  readonly min: number;
  /** Sin tope superior cuando el límite no lo tiene. */
  readonly max?: number;
  /** Nombra el extremo que falló en el mensaje: "límite" o "desplazamiento". */
  readonly field: string;
  /** Rango aceptado, tal como se lee: "entre 1 y 100". */
  readonly range: string;
}

/** Indica si el entero cae dentro del rango; sin `max` solo se mira el piso. */
const inRange = (value: number, min: number, max?: number): boolean =>
  value >= min && (max === undefined || value <= max);

/** Un entero válido o error: la página nunca se recorta en silencio. */
const resolveBound = ({
  requested,
  fallback,
  min,
  max,
  field,
  range,
}: PageBound): number => {
  if (requested === undefined) {
    return fallback;
  }

  if (!Number.isInteger(requested) || !inRange(requested, min, max)) {
    throw new InvalidPageError(
      `el ${field} ${requested} debe ser un entero ${range}`,
    );
  }

  return requested;
};

/** La página viaja resuelta al puerto: el adaptador no aplica reglas propias. */
const resolvePage = (page: CategorySearchPage | undefined): ResolvedPage => ({
  offset: resolveBound({
    requested: page?.offset,
    fallback: DEFAULT_OFFSET,
    min: 0,
    field: "desplazamiento",
    range: "mayor o igual a 0",
  }),
  limit: resolveBound({
    requested: page?.limit,
    fallback: DEFAULT_LIMIT,
    min: MIN_LIMIT,
    max: MAX_LIMIT,
    field: "límite",
    range: `entre ${MIN_LIMIT} y ${MAX_LIMIT}`,
  }),
});

/**
 * Consultas de categoría: solo lectura, sin mutar nada.
 *
 * Una sola operación, `search`, que normaliza la página, llama una sola vez al
 * puerto y devuelve la ventana con el total del mismo filtro. No resuelve ni
 * crea atributos: la lectura no toca el puerto de atributos. Devuelve entidades
 * `Category`, sin DTO ni mapper.
 */
export default class CategoryQueries {
  private readonly _categoryRepository: CategoryRepository;

  constructor(categoryRepository: CategoryRepository) {
    this._categoryRepository = categoryRepository;
  }

  async search(input: CategorySearchInput): Promise<CategorySearchResult> {
    // Se valida la página antes de leer: una página inválida no llega al puerto.
    const page = resolvePage(input.page);

    const found = await this._categoryRepository.search({
      // `text` se omite cuando no vino: ausente es "todas", no vacío.
      ...(input.text === undefined ? {} : { text: input.text }),
      offset: page.offset,
      limit: page.limit,
    });

    return {
      items: found.items,
      total: found.total,
      offset: page.offset,
      limit: page.limit,
    };
  }
}
