-- El orden de búsqueda se apoya en el nombre plegado, con el id de desempate para que
-- las páginas sean estables (S8). Las dos columnas van con la colación del `ORDER BY`:
-- un índice con la colación de la base no ordena igual y el planificador termina
-- ordenando la tabla entera en cada página.
create index articles_name_folded on articles (name_folded collate "C", id collate "C");

-- Sin este índice, comprobar la referencia al quitar una categoría recorre todos los
-- artículos (S13).
create index articles_category on articles (category_id);
