import { generatedScripts } from "./sql.generated.js";

/** Los cuatro esquemas de dominio del catálogo (S2). */
export type CatalogDomain = keyof typeof generatedScripts;

/**
 * Orden de creación: un esquema sólo puede referenciar esquemas que ya existen, así
 * que la lista va de la dependencia a quien depende (S5).
 */
export const catalogDomains: readonly CatalogDomain[] = [
  "attributes",
  "categories",
  "articles",
  "compatibilities",
];

/** Lo que puede medir un identificador en PostgreSQL (`NAMEDATALEN - 1`). */
const MAX_IDENTIFIER_LENGTH = 63;

/** El sufijo más largo que un dominio le agrega al nombre base, con su guión bajo. */
const longestSuffix = Math.max(
  ...catalogDomains.map((domain) => domain.length + 1),
);

/**
 * Lo que puede medir el nombre base de un catálogo: a cada esquema se le agrega
 * `_<dominio>` y el sufijo más largo tiene que entrar en el límite del identificador
 * (S7).
 */
export const MAX_CATALOG_NAME_LENGTH = MAX_IDENTIFIER_LENGTH - longestSuffix;

/** El nombre del esquema de un dominio: `<base>_<dominio>` (S2). */
export const schemaNameOf = (base: string, domain: CatalogDomain): string =>
  `${base}_${domain}`;

/** Los cuatro esquemas de un catálogo, en orden de creación (S5). */
export const schemaNamesOf = (base: string): readonly string[] =>
  catalogDomains.map((domain) => schemaNameOf(base, domain));

/** Los esquemas de un catálogo, por dominio. */
export interface CatalogSchemas {
  readonly attributes: string;
  readonly categories: string;
  readonly articles: string;
  readonly compatibilities: string;
}

/** Los cuatro esquemas de un catálogo por dominio, ya validados como identificadores. */
export const catalogSchemasOf = (base: string): CatalogSchemas => ({
  attributes: schemaNameOf(base, "attributes"),
  categories: schemaNameOf(base, "categories"),
  articles: schemaNameOf(base, "articles"),
  compatibilities: schemaNameOf(base, "compatibilities"),
});

/** Los scripts de un dominio, en el orden en que hay que aplicarlos (S3). */
export const scriptsOf = (domain: CatalogDomain): readonly string[] =>
  generatedScripts[domain];

/**
 * El `search_path` de un catálogo: sus cuatro esquemas primero y, después, los extras.
 *
 * El orden es la garantía: una tabla homónima de otro motor o del sistema que hospeda no
 * le gana a la del catálogo, porque su esquema va después. Lo usa el adaptador al abrir
 * una sesión y lo usa un host que arma una sola sesión para todos los motores (S8).
 */
export const catalogSearchPath = (
  base: string,
  extra: readonly string[] = [],
): readonly string[] => [...schemaNamesOf(base), ...extra];
