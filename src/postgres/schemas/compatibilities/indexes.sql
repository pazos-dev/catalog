create index compatibilities_article on compatibilities (article_id, declared_at);

-- El objetivo vacío cubre cualquier equipo: se encuentra sin tocar los pares.
create index compatibilities_empty_target on compatibilities (id collate "C") where target_count = 0;

-- El equipo se busca por par, no recorriendo los enunciados del catálogo.
create index compatibility_targets_pair on compatibility_targets (attribute_id, value_folded);
