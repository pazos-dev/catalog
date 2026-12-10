/**
 * DDL del esquema del catálogo, en el orden en que hay que crearlo (S2).
 *
 * Va **sin calificar** a propósito: cada objeto cae en el esquema que resuelve el
 * `search_path` de la conexión, así que el mismo DDL sirve para cualquier esquema
 * de prueba y no hace falta versionarlo. Se aplica entero después de un
 * `drop schema ... cascade`, que es toda la "migración" que hay (S3).
 *
 * Lo que el esquema **sí** garantiza es la unicidad dura del almacén (S9): el id
 * del artículo, el id de la variante —único en todo el catálogo— y el sku de la
 * variante son claves. También garantiza las dos referencias que hacen legible un
 * artículo guardado (S13): `articles.category_id` referencia `categories (id)` y
 * `category_attributes.attribute_id` referencia `attributes (id)`, **las dos sin
 * cascada**, así que la baja de una categoría con artículos o de un atributo que
 * una categoría declara se rechaza en vez de dejar un artículo que no se puede
 * reconstruir. Las demás referencias entre agregados —valor a atributo,
 * compatibilidad a artículo— las juzga el motor, como en el adaptador en memoria.
 *
 * El orden de las listas es significativo (S7): `values`, `variants`, los valores
 * de cada variante y el objetivo de una compatibilidad llevan su columna
 * `position` y se leen con `ORDER BY`.
 */
export const schemaStatements: readonly string[] = [
  `create table attributes (
     id text primary key,
     name text not null,
     creates_variant boolean not null,
     saved_at bigserial not null
   )`,

  `create table categories (
     id text primary key,
     name text not null,
     name_folded text not null
   )`,

  // La misma colación que el `ORDER BY` de la búsqueda, por la misma razón que en
  // `articles_name_folded`.
  `create index categories_name_folded on categories (name_folded collate "C", id collate "C")`,

  `create table category_attributes (
     category_id text not null references categories (id) on delete cascade,
     position integer not null,
     attribute_id text not null references attributes (id),
     primary key (category_id, position)
   )`,

  // Sin este índice, comprobar la referencia al quitar un atributo recorre la
  // declaración de todas las categorías (S13).
  `create index category_attributes_attribute on category_attributes (attribute_id)`,

  // Sin cascada: el artículo se lee con su categoría, así que la baja que dejaría
  // de poder reconstruirlo se rechaza (S13).
  `create table articles (
     id text primary key,
     name text not null,
     name_folded text not null,
     category_id text not null references categories (id),
     revision integer not null
   )`,

  // El orden de búsqueda se apoya en el nombre plegado, con el id de desempate
  // para que las páginas sean estables (S8). Las dos columnas van con la
  // colación del `ORDER BY`: un índice con la colación de la base no ordena igual
  // y el planificador termina ordenando la tabla entera en cada página.
  `create index articles_name_folded on articles (name_folded collate "C", id collate "C")`,

  // Sin este índice, comprobar la referencia al quitar una categoría recorre
  // todos los artículos (S13).
  `create index articles_category on articles (category_id)`,

  `create table article_values (
     article_id text not null references articles (id) on delete cascade,
     position integer not null,
     attribute_id text not null,
     value text not null,
     primary key (article_id, position)
   )`,

  // El id de la variante es clave primaria por sí mismo: único en todo el
  // catálogo, que es la garantía que el motor delega al almacén (S9).
  `create table article_variants (
     id text primary key,
     article_id text not null references articles (id) on delete cascade,
     position integer not null,
     name text not null,
     sku text not null,
     constraint article_variants_sku_key unique (sku),
     constraint article_variants_position_key unique (article_id, position)
   )`,

  // `article_variants` no lleva índice por `article_id`: el único
  // `(article_id, position)` ya lo cubre como prefijo y otro igual sólo encarece
  // la escritura.
  `create table article_variant_values (
     variant_id text not null references article_variants (id) on delete cascade,
     position integer not null,
     attribute_id text not null,
     value text not null,
     primary key (variant_id, position)
   )`,

  // `declared_at` no es una fecha: es el orden de alta, el mismo que respeta el
  // adaptador en memoria al devolver los enunciados de un artículo (S11).
  // La firma es del hecho completo y va en `jsonb`: comparar listas con `text`
  // exige un separador, y cualquier separador puede aparecer en un valor. Lo que
  // se indexa es su resumen `sha256`, de tamaño fijo: el `jsonb` entero no entra
  // en el techo del btree y un objetivo largo nunca llegaría a guardarse. La
  // igualdad exacta la hace el adaptador, que compara la firma completa.
  // `target_count` es cuántos pares exige el enunciado, y el enunciado es
  // inmutable: con ese número la lectura por equipo cuenta en vez de recorrer.
  `create table compatibilities (
     id text primary key,
     article_id text not null,
     effect text not null check (effect in ('include', 'exclude')),
     signature jsonb not null,
     signature_hash text not null,
     target_count integer not null,
     declared_at bigserial not null,
     constraint compatibilities_signature_hash_key unique (signature_hash)
   )`,

  `create index compatibilities_article on compatibilities (article_id, declared_at)`,

  // El objetivo vacío cubre cualquier equipo: se encuentra sin tocar los pares.
  `create index compatibilities_empty_target on compatibilities (id collate "C") where target_count = 0`,

  `create table compatibility_targets (
     compatibility_id text not null references compatibilities (id) on delete cascade,
     position integer not null,
     attribute_id text not null,
     value text not null,
     value_folded text not null,
     primary key (compatibility_id, position)
   )`,

  // El equipo se busca por par, no recorriendo los enunciados del catálogo.
  `create index compatibility_targets_pair on compatibility_targets (attribute_id, value_folded)`,
];
