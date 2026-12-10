# Esquemas por dominio y puerta de entrada

Issue #2 (`pazos-dev/catalog`), rama `rewrite/engine-v2`. El DDL de Postgres deja de ser
una lista plana en `schema.ts`: un esquema real por dominio, una carpeta por esquema con
su DDL en `.sql`, un módulo generado que el paquete publica, y una clase de entrada que
agrupa la conexión y los llamados. Reemplaza S2, S3, S5 y S16 de `adaptador-postgres.md`.

## Specs

S1. **Una clase de entrada agrupa conexión y llamados.** `Catalog.open({ connectionString })`
construye el pool con el `search_path` de los esquemas de dominio y expone
`articles()`, `categories()`, `attributes()`, `compatibilities()`, `createSchema()` y
`close()`; `Catalog.withPool(pool, nombre)` cubre el pool armado por el llamador. Decisión
del dueño: "una clase que se encarga de las coneccionesby los llamados paara tenrrlontodo
agrupado".

S2. **Un esquema Postgres real por dominio.** Los dominios son `attributes`, `categories`,
`articles` y `compatibilities`, y cada uno vive en su propio esquema. Los nombres derivan
de un nombre base: `<base>_<dominio>`. Decisión del dueño: "Esquema real por dominio".

S3. **El DDL vive en `.sql` por dominio y se genera a `.ts`.** El fuente es
`src/postgres/schemas/<dominio>/{tables,indexes}.sql`; `scripts/generate-sql.mjs` produce
`src/postgres/schemas/sql.generated.ts`, que es lo único que se compila. El paquete sigue
publicando sólo JavaScript: ni los `.sql` ni un paso de copia viajan en `dist/`. Decisión
del dueño: ".sql fuente + .ts generado".

S4. **No hay triggers ni vistas nuevas.** El DDL publica tablas, índices y claves foráneas.
Los triggers y las vistas quedan como archivos `<dominio>/triggers.sql` y
`<dominio>/views.sql` cuando alguno haga falta; hoy el motor ya valida esas reglas.
Decisión del dueño: "Nada nuevo por ahora".

S5. **Las referencias entre agregados son claves foráneas entre esquemas, sin cascada.**
`articles.articles.category_id` referencia `categories.categories (id)` y
`categories.category_attributes.attribute_id` referencia `attributes.attributes (id)`. Los
esquemas se crean en orden de dependencia: `attributes`, `categories`, `articles`,
`compatibilities`.

S6. **Los adaptadores no cambian: siguen usando nombres sin calificar.** El pool resuelve
los cuatro esquemas por `search_path`, así que ninguna consulta del adaptador se califica
y el aislamiento por esquema sigue siendo del llamador, no del adaptador.

S7. **El reinicio borra y crea los cuatro esquemas.** `createSchema(pool, base)` valida el
nombre base con `assertSchemaName`, exige además que el sufijo de dominio entre en el
límite de 63 bytes (base de hasta 47), mantiene la guarda del prefijo `catalog_test_` o
`confirmDestructiveReset`, comprueba antes de borrar que el pool resuelva los cuatro
esquemas y devuelve los nombres creados.

S8. **Cada archivo de prueba sigue aislando su propio catálogo.** La base es
`catalog_test_<label>_<sufijo>` y los cuatro esquemas derivados comparten esa base, así
que dos procesos de vitest no se pisan.

S9. **El DDL generado se verifica en las pruebas.** Un test corre el generador en modo
`--check`: editar un `.sql` sin regenerar el `.ts` falla.

## Tasks

Corte 1, `33d3701`, "feat(postgres): give each domain its own schema and keep the DDL in
.sql":

- T1 — Extraer el DDL a `src/postgres/schemas/<dominio>/{tables,indexes}.sql`. S2, S3. Inline.
- T2 — Generador `.sql → .ts` con modo `--check`, script `generate:sql` en `package.json` y
  test de vigencia. S3, S9. Inline.
- T3 — `schemas/index.ts`: nombres derivados, orden de creación, scripts por dominio y
  `assertCatalogName`. S2, S5, S8. Inline.
- T4 — `createSchema` multi-esquema: borrado, creación por dominio con `search_path`
  local y chequeo de los cuatro esquemas. S5, S7, S8. Inline.
- T6 (primera mitad) — Harness y guardas adaptados al catálogo de cuatro esquemas. S5, S7,
  S8. Inline.

Corte 2, `1c229ee`, "feat(postgres): open the catalog through Catalog, the entry for
connection and calls":

- T5 — Clase `Catalog` (`open`, `withPool`, `createSchema`, los cuatro adaptadores,
  `close`) y exports de `catalog/postgres`. S1, S6. Inline.
- T6 (segunda mitad) — `postgresSchemas.test.ts`: esquemas reales, tablas por esquema,
  claves foráneas entre esquemas y dos catálogos aislados. S2, S5, S8. Inline.

Corte 3, este commit, documentación:

- T7 — README (sección PostgreSQL) y documentos ODD. S1-S9. Inline.

## Log

L1. Pedido del dueño, textual: "es que estaba el catalogo asi primero hasbun refactor del
codigo ennposgrees para uqe organices todo crea un calog db para lanpuerta de entrada y
separa los schemas enncsrpetas cada jno con sus index ontriger o view de ser necesario".

L2. Respuestas del dueño al cuestionario de diseño, textuales: 1) "una clase que se encarga
de las coneccionesby los llamados paara tenrrlontodo agrupado"; 2) "Esquema real por
dominio"; 3) ".sql fuente + .ts generado"; 4) "Nada nuevo por ahora".

L3. Alcance: cambia la spec del adaptador Postgres, no el motor. `adaptador-postgres.md`
conserva sus S1, S4 y S6-S15; S2, S3, S5 y S16 quedan reemplazadas por las S de este
documento y allí se anota el cambio.
L4. Revisión independiente de este corte: S1-S9 verificados con evidencia (generador en sync y su sonda
negativa, build sin .sql en dist/, 463 pruebas, esquemas y claves foráneas entre esquemas muestreadas en
PostgreSQL, y cero triggers, vistas o funciones). Encontró dos afirmaciones falsas del README —que
Catalog.withPool arma el search_path cuando en realidad lo exige al pool del llamador, y que hay un .sql por
dominio cuando hay dos por dominio en tres de los cuatro— corregidas en el mismo corte. También propuso
cubrir la mitad negativa de S9: se agregó test/postgres/generatedSqlCheck.test.ts, que edita un .sql en una
copia y espera "DDL generado desactualizado". Queda sin verificar otro servidor u otra versión de
PostgreSQL, y quedan 360 esquemas planos catalog_test_* de corridas anteriores al cambio en la base local.

## Specs (corte 4: el código por dominio)

S10. **El adaptador Postgres se organiza por dominio.** Cada dominio tiene su carpeta —`src/postgres/articles/`,
`categories/`, `attributes/`, `compatibilities/`— con su `repository.ts` y su `queries.ts`, y los helpers
transversales (errores, violaciones, transacciones, agrupación de filas) viven en `src/postgres/shared/`.
Criterio del dueño: "separa pro carpetas tambien las consultas consultas mijo".

S11. **Las consultas salen a `queries.ts` sin cambiar el puerto.** Los métodos `find*` y `search` de cada
repositorio pasan a `<dominio>/queries.ts` y el repositorio los delega, como ya hacía el adaptador de
artículos con su reader. Nombres, firmas, SQL y comportamiento no cambian; los puertos de cada agregado
quedan igual. Alcance elegido por el dueño: "Carpetas + consultas en su archivo".

S12. **La superficie pública no cambia.** `catalog/postgres` exporta exactamente lo mismo que antes y cada
carpeta nueva tiene su `index.ts`; el `index.ts` de `src/postgres/` sigue siendo el único salto que importa
el resto del paquete.

S13. **Ningún archivo queda por encima de 500 líneas.** Los que pasen de 300 se reportan, como pide la skill
de ingeniería pragmática; partir el repositorio de artículos quedó fuera del alcance elegido.

## Tasks (corte 4)

- T8 — Reorganizar `src/postgres/` en carpetas por dominio, separar las consultas de las escrituras y mover
  los helpers a `shared/`. S10-S13. Inline, sin cambios de comportamiento. Commit: `dbce97e`.
