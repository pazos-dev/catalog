/**
 * DDL del catálogo por dominio, generado desde los `.sql` de `src/postgres/schemas`.
 *
 * No se edita a mano: `pnpm generate:sql` lo reescribe desde los archivos fuente, y
 * `test/postgres/generatedSql.test.ts` falla si quedó viejo.
 */

export const generatedScripts = {
  attributes: [
    `-- Atributos del catálogo: los que una categoría declara y los que un artículo
-- declara con un valor.
--
-- Nombres sin calificar a propósito: el DDL se aplica con el \`search_path\` puesto en
-- el esquema de este dominio, así que el mismo archivo sirve para cualquier catálogo
-- (S2, S6). Sin índice propio: la clave primaria es el único acceso y \`saved_at\` sólo
-- guarda el orden de alta.

create table attributes (
  id text primary key,
  name text not null,
  creates_variant boolean not null,
  saved_at bigserial not null
);
`,
  ],
  categories: [
    `-- Categorías y los atributos que cada una declara, en orden (S7 del adaptador).
--
-- \`category_attributes.attribute_id\` referencia el esquema \`attributes\` sin cascada:
-- la baja de un atributo que una categoría declara se rechaza en vez de dejar una
-- declaración huérfana. \`category_id\` sí cae con su categoría: la declaración no se
-- lee sola (S5, S13).

create table categories (
  id text primary key,
  name text not null,
  name_folded text not null
);

create table category_attributes (
  category_id text not null references categories (id) on delete cascade,
  position integer not null,
  attribute_id text not null references attributes (id),
  primary key (category_id, position)
);
`,
    `-- La misma colación que el \`ORDER BY\` de la búsqueda, por la misma razón que en
-- \`articles_name_folded\`.
create index categories_name_folded on categories (name_folded collate "C", id collate "C");

-- Sin este índice, comprobar la referencia al quitar un atributo recorre la
-- declaración de todas las categorías (S13).
create index category_attributes_attribute on category_attributes (attribute_id);
`,
  ],
  articles: [
    `-- Artículos, sus valores y sus variantes (S7, S9 del adaptador).
--
-- Sin cascada en \`category_id\`: el artículo se lee con su categoría, así que la baja
-- que dejaría de poder reconstruirlo se rechaza (S5, S13). Las listas del agregado
-- cuelgan del artículo y se borran con él.
--
-- El id de la variante es clave primaria por sí mismo: único en todo el catálogo, que
-- es la garantía que el motor delega al almacén (S9).

create table articles (
  id text primary key,
  name text not null,
  name_folded text not null,
  category_id text not null references categories (id),
  revision integer not null
);

create table article_values (
  article_id text not null references articles (id) on delete cascade,
  position integer not null,
  attribute_id text not null,
  value text not null,
  primary key (article_id, position)
);

create table article_variants (
  id text primary key,
  article_id text not null references articles (id) on delete cascade,
  position integer not null,
  name text not null,
  sku text not null,
  constraint article_variants_sku_key unique (sku),
  constraint article_variants_position_key unique (article_id, position)
);

-- \`article_variants\` no lleva índice por \`article_id\`: el único
-- \`(article_id, position)\` ya lo cubre como prefijo y otro igual sólo encarece la
-- escritura.
create table article_variant_values (
  variant_id text not null references article_variants (id) on delete cascade,
  position integer not null,
  attribute_id text not null,
  value text not null,
  primary key (variant_id, position)
);
`,
    `-- El orden de búsqueda se apoya en el nombre plegado, con el id de desempate para que
-- las páginas sean estables (S8). Las dos columnas van con la colación del \`ORDER BY\`:
-- un índice con la colación de la base no ordena igual y el planificador termina
-- ordenando la tabla entera en cada página.
create index articles_name_folded on articles (name_folded collate "C", id collate "C");

-- Sin este índice, comprobar la referencia al quitar una categoría recorre todos los
-- artículos (S13).
create index articles_category on articles (category_id);

-- La búsqueda por tokens entra como substring del nombre, y este índice trigram la
-- acelera: \`LIKE '%token%'\` se resuelve por los trigramas del patrón. Es sólo
-- velocidad —sin él las consultas siguen siendo correctas—, así que no lleva
-- condición de existencia: el esquema se rehace entero y el índice nace con él.
--
-- El opclass se nombra con el esquema **real** de la extensión, que se lee de
-- \`pg_extension.extnamespace\`, y no sin calificar: \`pg_trgm\` puede vivir en un esquema
-- que no esté en el \`search_path\` de la conexión —en esta máquina vive en otro— y el
-- \`create index\` fallaría con \`42704\` (S9).
do $$
declare
  extension_schema text;
begin
  select n.nspname
    into extension_schema
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'pg_trgm';

  if extension_schema is null then
    raise exception 'falta la extensión pg_trgm: createSchema la instala antes del DDL';
  end if;

  execute format(
    'create index articles_name_folded_trgm on articles using gin (name_folded %I.gin_trgm_ops)',
    extension_schema
  );
end
$$;
`,
  ],
  compatibilities: [
    `-- Enunciados de compatibilidad declarados por un artículo (S11 del adaptador).
--
-- \`declared_at\` no es una fecha: es el orden de alta, el mismo que respeta el adaptador
-- en memoria al devolver los enunciados de un artículo. La firma es del hecho completo y
-- va en \`jsonb\`: comparar listas con \`text\` exige un separador, y cualquier separador
-- puede aparecer en un valor. Lo que se indexa es su resumen \`sha256\`, de tamaño fijo: el
-- \`jsonb\` entero no entra en el techo del btree y un objetivo largo nunca llegaría a
-- guardarse. La igualdad exacta la hace el adaptador, que compara la firma completa.
-- \`target_count\` es cuántos pares exige el enunciado, y el enunciado es inmutable: con
-- ese número la lectura por equipo cuenta en vez de recorrer.

create table compatibilities (
  id text primary key,
  article_id text not null,
  effect text not null check (effect in ('include', 'exclude')),
  signature jsonb not null,
  signature_hash text not null,
  target_count integer not null,
  declared_at bigserial not null,
  constraint compatibilities_signature_hash_key unique (signature_hash)
);

create table compatibility_targets (
  compatibility_id text not null references compatibilities (id) on delete cascade,
  position integer not null,
  attribute_id text not null,
  value text not null,
  value_folded text not null,
  primary key (compatibility_id, position)
);
`,
    `create index compatibilities_article on compatibilities (article_id, declared_at);

-- El objetivo vacío cubre cualquier equipo: se encuentra sin tocar los pares.
create index compatibilities_empty_target on compatibilities (id collate "C") where target_count = 0;

-- El equipo se busca por par, no recorriendo los enunciados del catálogo.
create index compatibility_targets_pair on compatibility_targets (attribute_id, value_folded);
`,
  ],
} as const;
