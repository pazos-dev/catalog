-- Categorías y los atributos que cada una declara, en orden (S7 del adaptador).
--
-- `category_attributes.attribute_id` referencia el esquema `attributes` sin cascada:
-- la baja de un atributo que una categoría declara se rechaza en vez de dejar una
-- declaración huérfana. `category_id` sí cae con su categoría: la declaración no se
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
