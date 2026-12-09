import type Article from "../../domain/article/article.js";
import type { ArticleAttributeValue } from "../../domain/article/article.js";
import type ArticleVariant from "../../domain/article/articleVariant.js";
import type {
  ArticleValueInput,
  ArticleVariantInput,
} from "./articleValues.js";

/** Un valor ya resuelto, como par comparable. */
type ValuePair = [attributeId: string, value: string];

/** La identidad de una variante tal como la informó el llamador. */
export interface InformedVariant {
  /** `undefined` es "no lo informó": el motor lo generó en el alta anterior. */
  readonly id: string | undefined;
  readonly sku: string | undefined;
  readonly name: string | undefined;
}

/** Orden de textos, sin depender del `locale`. */
const byText = (left: string, right: string): number => {
  if (left === right) {
    return 0;
  }

  return left < right ? -1 : 1;
};

/** Orden de los pares: primero el atributo, después el valor. */
const byValuePair = (left: ValuePair, right: ValuePair): number => {
  const byAttribute = byText(left[0], right[0]);

  return byAttribute === 0 ? byText(left[1], right[1]) : byAttribute;
};

/**
 * Los valores como multiconjunto: el orden no cambia la request.
 *
 * El atributo ya viene resuelto a id en el artículo construido, y la resolución
 * es la misma para el guardado y para el reintento, así que comparar ids es
 * comparar los nombres que informó el llamador.
 */
const valuesKey = (values: readonly ArticleAttributeValue[]): string =>
  JSON.stringify(
    values
      .map(({ attributeId, value }): ValuePair => [attributeId, value])
      .sort(byValuePair),
  );

/**
 * Las variantes como multiconjunto de sus valores.
 *
 * Los ids y los skus no entran: el motor genera unos nuevos en cada alta, así
 * que compararlos convertiría todo reintento en un conflicto.
 */
const variantsKey = (variants: readonly ArticleVariant[]): string =>
  JSON.stringify(
    variants.map((variant) => valuesKey(variant.attributes)).sort(),
  );

/** Lo que el llamador informó, copiado antes de la primera espera. */
export interface InformedInput {
  readonly values?: readonly ArticleValueInput[] | undefined;
  readonly variants?: readonly ArticleVariantInput[] | undefined;
}

/** Un objeto se copia; cualquier otra forma se pasa igual para que el guard la juzgue. */
const isEntry = (value: unknown): boolean =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Copia un valor informado; una forma inválida llega intacta al guard. */
const copyValue = (entry: ArticleValueInput): ArticleValueInput =>
  isEntry(entry) ? { attribute: entry.attribute, value: entry.value } : entry;

/** Copia una variante entera: la identidad y los valores que el motor lee después. */
const copyVariant = (variant: ArticleVariantInput): ArticleVariantInput => {
  if (!isEntry(variant)) {
    return variant;
  }

  const copied: {
    id?: string;
    name?: string;
    sku?: string;
    values?: readonly ArticleValueInput[];
  } = {};

  if (variant.id !== undefined) {
    copied.id = variant.id;
  }

  if (variant.name !== undefined) {
    copied.name = variant.name;
  }

  if (variant.sku !== undefined) {
    copied.sku = variant.sku;
  }

  // Solo se copia una lista: `null` sigue siendo `null` y el guard lo rechaza.
  if (Array.isArray(variant.values)) {
    copied.values = variant.values.map(copyValue);
  } else if (variant.values !== undefined) {
    copied.values = variant.values as unknown as readonly ArticleValueInput[];
  }

  return copied;
};

/**
 * Copia lo que el llamador informó, en el orden recibido.
 *
 * El caso de uso la toma **antes** de su primera espera: `resolve` corre después
 * de dos `await` y el predicado de idempotencia después de ellos, así que leer ahí
 * los objetos del llamador deja que los mute a mitad de camino y convierta un
 * conflicto real en un reintento idempotente.
 *
 * Una forma inválida no se juzga acá —la rechaza el dominio más adelante con
 * `ARTICLE_INVALID`—, así que la copia tolera, no revienta y no convierte `null`
 * en `undefined`: solo copia lo que es una lista.
 */
export const copyInformedInput = (input: {
  values?: readonly ArticleValueInput[] | undefined;
  variants?: readonly ArticleVariantInput[] | undefined;
}): InformedInput => ({
  values: Array.isArray(input.values)
    ? input.values.map(copyValue)
    : input.values,
  variants: Array.isArray(input.variants)
    ? input.variants.map(copyVariant)
    : input.variants,
});

/** La identidad que trae una variante informada. */
const identityOf = ({
  id,
  sku,
  name,
}: ArticleVariantInput): InformedVariant => ({ id, sku, name });

/** Cuántos campos de identidad informó el llamador. */
const informedFields = ({ id, sku, name }: InformedVariant): number =>
  [id, sku, name].filter((field) => field !== undefined).length;

/** La identidad informada está en esta variante guardada. */
const fitsStored = (
  identity: InformedVariant,
  stored: ArticleVariant,
): boolean =>
  (identity.id === undefined || identity.id === stored.id) &&
  (identity.sku === undefined || identity.sku === stored.sku) &&
  (identity.name === undefined || identity.name === stored.name);

/** Una variante informada, con la clave de sus valores ya resueltos. */
interface InformedPlace {
  readonly identity: InformedVariant;
  readonly key: string;
  readonly fields: number;
}

/**
 * Exige cada identidad informada en la variante guardada que lleva sus valores.
 *
 * Comparar ids, skus y nombres como tres conjuntos sueltos deja pasar un cruce
 * entre variantes: el reintento `[{sku: "L", ...M}, {sku: "M", ...L}]` sobre un
 * guardado `[{sku: "M", ...M}, {sku: "L", ...L}]` tiene los mismos valores y los
 * mismos skus, pero no es la misma request.
 *
 * El guardado puede traer variantes repetidas en valores, así que una guardada
 * satisface a una sola informada (se marca usada) y eligen primero las informadas
 * que traen más identidad: una que no informó nada no puede quedarse con la única
 * guardada que otra necesita.
 *
 * `Article.buildVariants` construye una variante por entrada y en el mismo orden,
 * así que la variante `i` del artículo construido lleva los valores resueltos de
 * la informada `i`; el emparejamiento es por valores contra el **guardado**, que
 * puede haber llegado en otro orden.
 */
const keptInformedPlaces = (
  stored: Article,
  candidate: Article,
  informed: readonly ArticleVariantInput[],
): boolean => {
  const places: InformedPlace[] = [];

  for (const [index, variant] of informed.entries()) {
    const resolved = candidate.variants[index];

    if (resolved === undefined) {
      return false;
    }

    const identity = identityOf(variant);

    places.push({
      identity,
      key: valuesKey(resolved.attributes),
      fields: informedFields(identity),
    });
  }

  const taken = new Set<number>();
  const ordered = [...places].sort((left, right) => right.fields - left.fields);

  return ordered.every((place) => {
    const match = stored.variants.findIndex(
      (variant, index) =>
        !taken.has(index) &&
        valuesKey(variant.attributes) === place.key &&
        fitsStored(place.identity, variant),
    );

    if (match === -1) {
      return false;
    }

    taken.add(match);

    return true;
  });
};

/**
 * Predicado de idempotencia del alta (S23): indica si el artículo guardado
 * representa la misma request que la entrada que acaba de llegar.
 *
 * Compara lo que el llamador informó — nombre, categoría, los valores del
 * artículo, los valores de cada variante y, cuando los trae, su id, sku y nombre —
 * y no lo que el motor generó. Los tres campos de la variante son condicionales
 * por la misma razón: omitidos, el motor los genera en cada alta.
 *
 * Del input alcanzan las variantes informadas, que son lo único que no quedó ya
 * resuelto en el artículo construido; el caso de uso copia la entrada con
 * `copyInformedInput` antes de la primera espera, así que el llamador no puede
 * cambiarla a mitad de camino.
 *
 * Vive en la capa de aplicación porque necesita la entrada y los nombres de
 * atributo además del artículo ya construido.
 */
export const representsSameRequest = (
  stored: Article,
  candidate: Article,
  informedVariants: readonly ArticleVariantInput[],
): boolean =>
  stored.name === candidate.name &&
  stored.categoryId === candidate.categoryId &&
  valuesKey(stored.attributes) === valuesKey(candidate.attributes) &&
  variantsKey(stored.variants) === variantsKey(candidate.variants) &&
  keptInformedPlaces(stored, candidate, informedVariants);

/** Los valores en el orden guardado, como par comparable. */
const orderedValuesKey = (values: readonly ArticleAttributeValue[]): string =>
  JSON.stringify(
    values.map(({ attributeId, value }): ValuePair => [attributeId, value]),
  );

/**
 * Indica si el candidato reconstruido desde el estado nuevo ya está guardado (S5).
 *
 * Es el predicado del reintento de una actualización, no el del alta: acá la
 * entrada puede ser parcial, así que el candidato se reconstruye **desde la foto
 * nueva** con la misma entrada (L7) y se compara entero con ella — nombre,
 * categoría, los valores del artículo en su orden y las variantes en su orden con
 * nombre y valores.
 *
 * El id y el sku se comparan **sólo cuando el llamador los informó**: si el motor
 * los generó, cambian en cada reconstrucción y compararlos convertiría todo
 * reintento en conflicto (S5). Si el llamador los informó, en cambio, son parte de
 * lo pedido: un cambio de sku que no llegó a guardarse tiene que verse como
 * conflicto y no como reintento aplicado.
 */
export const representsAppliedUpdate = (
  stored: Article,
  candidate: Article,
  informedVariants: readonly ArticleVariantInput[],
): boolean =>
  stored.name === candidate.name &&
  stored.categoryId === candidate.categoryId &&
  orderedValuesKey(stored.attributes) ===
    orderedValuesKey(candidate.attributes) &&
  stored.variants.length === candidate.variants.length &&
  stored.variants.every((variant, index) => {
    const rebuilt = candidate.variants[index];
    const informed = informedVariants[index];

    return (
      rebuilt !== undefined &&
      variant.name === rebuilt.name &&
      orderedValuesKey(variant.attributes) ===
        orderedValuesKey(rebuilt.attributes) &&
      (informed?.id === undefined || variant.id === rebuilt.id) &&
      (informed?.sku === undefined || variant.sku === rebuilt.sku)
    );
  });
