-- Artículos, sus valores y sus variantes (S7, S9 del adaptador).
--
-- Sin cascada en `category_id`: el artículo se lee con su categoría, así que la baja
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

-- `article_variants` no lleva índice por `article_id`: el único
-- `(article_id, position)` ya lo cubre como prefijo y otro igual sólo encarece la
-- escritura.
create table article_variant_values (
  variant_id text not null references article_variants (id) on delete cascade,
  position integer not null,
  attribute_id text not null,
  value text not null,
  primary key (variant_id, position)
);
