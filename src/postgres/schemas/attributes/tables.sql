-- Atributos del catálogo: los que una categoría declara y los que un artículo
-- declara con un valor.
--
-- Nombres sin calificar a propósito: el DDL se aplica con el `search_path` puesto en
-- el esquema de este dominio, así que el mismo archivo sirve para cualquier catálogo
-- (S2, S6). Sin índice propio: la clave primaria es el único acceso y `saved_at` sólo
-- guarda el orden de alta.

create table attributes (
  id text primary key,
  name text not null,
  creates_variant boolean not null,
  saved_at bigserial not null
);
