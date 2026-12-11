-- Enunciados de compatibilidad declarados por un artículo (S11 del adaptador).
--
-- `declared_at` no es una fecha: es el orden de alta, el mismo que respeta el adaptador
-- en memoria al devolver los enunciados de un artículo. La firma es del hecho completo y
-- va en `jsonb`: comparar listas con `text` exige un separador, y cualquier separador
-- puede aparecer en un valor. Lo que se indexa es su resumen `sha256`, de tamaño fijo: el
-- `jsonb` entero no entra en el techo del btree y un objetivo largo nunca llegaría a
-- guardarse. La igualdad exacta la hace el adaptador, que compara la firma completa.
-- `target_count` es cuántos pares exige el enunciado, y el enunciado es inmutable: con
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
