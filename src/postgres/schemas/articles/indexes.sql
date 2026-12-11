-- El orden de búsqueda se apoya en el nombre plegado, con el id de desempate para que
-- las páginas sean estables (S8). Las dos columnas van con la colación del `ORDER BY`:
-- un índice con la colación de la base no ordena igual y el planificador termina
-- ordenando la tabla entera en cada página.
create index articles_name_folded on articles (name_folded collate "C", id collate "C");

-- Sin este índice, comprobar la referencia al quitar una categoría recorre todos los
-- artículos (S13).
create index articles_category on articles (category_id);

-- La búsqueda por tokens entra como substring del nombre, y este índice trigram la
-- acelera: `LIKE '%token%'` se resuelve por los trigramas del patrón. Es sólo
-- velocidad —sin él las consultas siguen siendo correctas—, así que no lleva
-- condición de existencia: el esquema se rehace entero y el índice nace con él.
--
-- El opclass se nombra con el esquema **real** de la extensión, que se lee de
-- `pg_extension.extnamespace`, y no sin calificar: `pg_trgm` puede vivir en un esquema
-- que no esté en el `search_path` de la conexión —en esta máquina vive en otro— y el
-- `create index` fallaría con `42704` (S9).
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
