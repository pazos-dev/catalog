# Adaptador Postgres del motor de catálogo

Issue #2 (`pazos-dev/catalog`), rama `rewrite/engine-v2`. Persiste los cuatro puertos del motor
—artículos, categorías, atributos y compatibilidades— contra PostgreSQL, con el esquema en el paquete y
sin migraciones: la base de prueba se borra y se crea de nuevo.

## Specs

S1. **Postgres persiste los cuatro puertos.** `ArticleRepository`, `CategoryRepository`,
`AttributeRepository` y `CompatibilityRepository` tienen implementación contra PostgreSQL que cumple
los mismos contratos que los adaptadores en memoria, incluidos los errores nombrados por `code`.
Decisión del dueño: "hcaer el porsgrees", con alcance "los 4 puertos completos".

S2. **El esquema lo crea el paquete.** El DDL vive en el código, no en una carpeta de migraciones, y
publica tablas, índices únicos y claves foráneas. Decisión del dueño: "creas los schemas". Ampliada por
`esquemas-por-dominio.md` S2-S4: un archivo `.sql` por dominio, con el `.ts` generado y un esquema real por
dominio.

S3. **No hay migraciones: se borra y se crea de nuevo.** Reiniciar el catálogo es `DROP SCHEMA ... CASCADE`
de sus cuatro esquemas más `CREATE SCHEMA` y el DDL completo de cada dominio (ver `esquemas-por-dominio.md`
S7). No hay versionado de esquema, ni pasos incrementales, ni
`ALTER TABLE` de compatibilidad. Decisión del dueño: "no haces migraciones cambios en la bd se borra y
crea denuevo".

S4. **Es una base de prueba: no hay datos que preservar.** Decisión del dueño: "esto es todo prueba no
hya datosnreales". Eso es lo que hace aceptable el borrado de S3 y lo que permite que el reinicio corra
en el arranque de cada prueba de integración.

S5. **El acceso es una clase con métodos estáticos que delega en las implementaciones.** El adaptador no
se instancia a mano: `Postgres.articles(pool)`, `Postgres.categories(pool)`, `Postgres.attributes(pool)` y
`Postgres.compatibilities(pool)` devuelven la implementación del puerto correspondiente, y
`Postgres.createSchema(pool, name)` prepara el catálogo. Decisión del dueño: "un acceso mediante una
clase con metodos estaticos que llame. alas impelementaciones". La puerta de entrada que agrupa la conexión
y los llamados es `Catalog` (`esquemas-por-dominio.md` S1); `Postgres` sigue siendo el acceso a las
implementaciones.

S6. **La revisión del artículo es una columna y el compare-and-swap es una sola sentencia.** Se hereda
S2-S6 de `actualizacion-optimista.md`: `insert` guarda revisión 1, `update(article, expectedRevision)`
escribe `revision + 1` en un `UPDATE ... WHERE id = $1 AND revision = $2` y, si no afectó ninguna fila,
distingue `ARTICLE_NOT_FOUND` de `ARTICLE_STALE`. Leer la revisión y escribirla en dos pasos está
prohibido: rompe la garantía aunque los tests en memoria sigan verdes.

S7. **El orden es significativo y se guarda.** `Article.values`, `Article.variants`,
`ArticleVariant.attributes` y `Compatibility.target` son listas ordenadas: cada una lleva su columna de
posición y se leen con `ORDER BY`. Guardarlas como conjunto cambia el agregado.

S8. **El plegado de texto lo escribe el adaptador, no la base.** La búsqueda filtra por `text` sobre el
nombre sin distinguir mayúsculas ni acentos y ordena por nombre plegado, con la misma regla que el
motor: el adaptador guarda una columna con `foldText(name)` y la usa en `WHERE` y `ORDER BY ... , id`.
No se usa `unaccent` ni otra extensión, para que la paridad con el adaptador en memoria sea exacta y no
dependa de diccionarios de la instalación.

S9. **La unicidad dura es del almacén, y el rechazo se nombra como en memoria.** El id de artículo es
clave primaria (`ARTICLE_ALREADY_EXISTS`), el id de variante es clave primaria por sí mismo —S9 de
`actualizacion-optimista.md`: único en todo el catálogo, garantía de la infraestructura— y el sku de
variante lleva índice único global (`SKU_ALREADY_EXISTS`). El adaptador comprueba antes de escribir
para respetar el orden de S6, y traduce la violación de restricción si la carrera ganó igual: en ningún
caso queda una fila escrita.

S10. **Un rechazo no deja nada escrito.** `insert` y `update` corren en una transacción: el chequeo de
sku posterior al compare-and-swap, si falla, revierte también el cambio de revisión.

S11. **La compatibilidad guarda su firma plegada.** El duplicado se juzga por artículo, efecto y conjunto
de pares plegados sin importar el orden —S7 de `compatibilidad.md`—, así que la tabla lleva una columna
de firma con índice único y el adaptador la calcula con la misma función que usa la búsqueda. Cubre
cuando están todos los pares del objetivo, y el objetivo vacío cubre cualquier equipo: eso lo resuelve
la consulta, no el dominio.

S12. **Los tests de integración son la prueba, y corren contra un Postgres real.** Viven en
`tests/integration/` con el sufijo `postgres`, reciben la conexión por `CATALOG_PG_URL` (por defecto la
instancia local de desarrollo) y cada archivo usa su propio esquema, para no pisarse entre procesos.

S13. **La categoría con artículos no se borra, y la clave foránea lo impone.** Decisión del dueño ante
el defecto que encontró el verificador: la lectura del artículo dependía de que la categoría y las
definiciones de sus atributos siguieran existiendo, así que borrar la categoría dejaba artículos
ilegibles o hacía lanzar un error técnico. Ahora `articles.category_id` referencia `categories (id)` y
`category_attributes.attribute_id` referencia `attributes (id)`, las dos sin cascada: la baja se
rechaza con un error que nombra la categoría o el atributo. Es una desviación deliberada de la paridad
con el adaptador en memoria, que acepta las dos bajas; el motor llega a esta regla sin cambiar su
flujo, porque `CategoryCommands.persist` guarda los atributos nuevos antes de la categoría y el alta de
artículo resuelve la categoría antes de construirla. Consecuencia asumida: un alta de artículo con una
categoría nunca guardada se rechaza, y lo mismo una categoría que declare un atributo inexistente.

S14. **La lectura de un agregado corre entera en una sola foto.** Un artículo, una categoría o un
enunciado no viven en una fila: el padre y sus listas son consultas distintas, y leerlas sueltas deja que
una escritura concurrente devuelva una mezcla que nunca existió —una revisión vieja con variantes nuevas,
una categoría con nombre viejo y atributos nuevos, o un enunciado borrado con objetivo vacío, que cubre
cualquier equipo—. Toda lectura de un agregado va en una transacción `repeatable read` de sólo lectura, y
en una transacción las consultas de una misma conexión van en serie, nunca en paralelo.

S15. **La base se usa como almacén, no como escaneo.** Tres cosas medidas por el revisor de optimización y
que hay que corregir: el índice único de la firma en `jsonb` tiene el techo del btree (2704 bytes), así que
un enunciado de ~30 pares falla con un error técnico y nunca entra —se indexa un resumen de tamaño fijo y la
igualdad exacta queda en el chequeo—; los índices de orden se declaran con la misma colación del `ORDER BY`
(`collate "C"`), porque con la colación por defecto el planificador no los puede usar y cada página hace un
`Sort` sobre la tabla entera; y `findMatching` entra por el índice de pares en vez de recorrer el catálogo.
Aparte, `search` no cuenta dos veces cuando no hay filtro y no mantiene índices que ninguna consulta usa.

S16. **Un reinicio de esquema no puede destruir algo que no sea de prueba.** `createSchema` borra y crea, y
hoy acepta `public` y cualquier nombre de aplicación: un argumento de configuración puede vaciar una base
real. Ahora se niega con los esquemas del sistema y con `public`, y antes de borrar comprueba que el pool
resuelva los cuatro esquemas del catálogo, en orden de creación. Además, una transacción que no cierra limpia destruye la
conexión en vez de devolverla al pool con estado sucio, y los errores traducidos conservan su causa.

S17. **El código se puede mantener.** El adaptador de artículos se parte en lectura y escritura, la
transacción de escritura se extrae a un módulo como ya está la de lectura, el README deja de decir que no hay
claves foráneas —las hay, y sin cascada— y las pruebas cubren las carreras de traducción, el update que
reordena listas y los bordes que faltan.

S18. **Las fallas técnicas se distinguen de los bugs.** Las violaciones de restricción que el adaptador
traduce y los rechazos que no son de negocio —un esquema que no coincide, una conexión que no cierra— no
pueden salir como `Error` pelado: quien llama no tiene forma de saber si fue una carrera del almacén o un
defecto del motor. Van con una clase de infraestructura y un código estable, y conservan la causa original.
Los errores de negocio, además, aceptan `ErrorOptions` para no perder la causa al traducir.

S19. **La actualización no reescribe lo que no cambió.** Hoy `update` borra y reinserta todas las listas, así
que cambiar un nombre deja tuplas muertas en las cuatro tablas hijas (medido: 2.937 en `article_values`,
3.900 en `article_variant_values` y 1.934 en `article_variants` por cada 1.000 updates sobre 50 artículos).
La escritura pasa a ser un upsert por posición para las listas posicionales, un upsert por id para las
variantes, y un borrado acotado a lo que sobra. El compare-and-swap no se toca: sigue siendo una sentencia y
la revisión se juzga antes de escribir.

## Tasks

| ID  | Specs          | Qué entrega                                                                                       | Commit               |
| --- | -------------- | ------------------------------------------------------------------------------------------------- | -------------------- |
| T1  | S2-S5, S8, S13 | Dependencia `pg`, DDL, `Postgres.createSchema`, adaptadores de atributos y categorías, con tests  | `450e8bf`            |
| T2  | S6-S10         | Adaptador de artículos: revisión, sku único, orden, `stateOf` y búsqueda, con tests               | `1516246`            |
| T3  | S11            | Adaptador de compatibilidades: firma, cubre todos los pares y objetivo vacío, con tests           | `acdf7cd`            |
| T4  | S12, S5        | Export `./postgres`, README y registro de la entrega                                              | `8dcc0fc`            |
| T5  | S13            | Claves foráneas entre agregados, rechazo legible de las dos bajas y parity test de la lectura     | `450e8bf`, `8dcc0fc` |
| T6  | S14            | Foto por lectura en los tres agregados, con pruebas de escritura concurrente                      | `8c7cdf0`            |
| T7  | S15            | Firma por hash, índices con la colación del orden, `findMatching` por el índice de pares          | `d6329e0`            |
| T8  | S16            | `createSchema` acotado a esquemas de prueba, liberación segura de la conexión y errores con causa | `d6329e0`            |
| T9  | S17            | Reparto lectura/escritura del adaptador de artículos, transacción extraída, README y pruebas      | `d6329e0`            |
| T10 | S18            | Error de infraestructura con código estable, causa conservada y `audit` en los scripts            | `cb2ac0b`            |
| T11 | S19            | Update por delta en las listas hijas, sin tocar el compare-and-swap                               | `0f456ac`            |

## Log

L1. Pedido del dueño: "dale ok vamos. hcaer el porsgrees creas los schemas un acceso mediante una clase
con metodos estaticos que llame. alas impelementaciones. no haces migraciones cambios en la bd se borra
y crea denuevo esto es todo prueba no hya datosnreales."

L2. Decisiones del dueño sobre el corte: alcance "los 4 puertos completos" y driver
"pg (node-postgres) + @types/pg".

L3. Entorno verificado por el agente: PostgreSQL 18.6 escuchando en `127.0.0.1:5432`, conexión válida
con `postgres:postgres`; por socket peer no hay rol `zero` y `sudo` pide contraseña, así que el adaptador
y los tests van por TCP. No hay Docker en la máquina y no hace falta.

L4. Decisiones del agente al implementar, todas dentro de S1-S12 y ninguna que cambie el contrato:
ninguna clave foránea entre agregados (artículo→categoría, valor→atributo, compatibilidad→artículo),
porque el adaptador en memoria tampoco las tiene y una baja dejaría de comportarse igual; el orden se
desempata con `collate "C"` para parecerse al `<` de JavaScript; la firma de compatibilidad va en
`jsonb` —con `text` hacía falta un separador y todo separador puede aparecer en un valor, y además
Postgres no acepta bytes nulos en un texto—; y cada archivo de test usa su propio esquema, porque los
procesos de vitest corren en paralelo.

L5. Verificación del agente: `pnpm typecheck` limpio, `pnpm test` con 394 pruebas en 24 archivos (46 de
ellas de integración contra el Postgres real), `prettier --check` limpio.

L6. Pendiente de decisión del dueño: los commits. El acuerdo del proyecto es no commitear sin orden
explícita, así que T1-T4 quedan sin commit hasta que la dé.

L7. Hallazgo del verificador independiente (bloqueante): la lectura del artículo se apoyaba en las tablas
`categories` y `attributes`, así que borrar la categoría con `CategoryCommands.remove` dejaba el
artículo invisible (`findById` null y página incoherente con `total` en 1) y borrar un atributo declarado
hacía lanzar un error técnico. El adaptador en memoria devuelve el artículo en los dos casos.

L8. Decisión del dueño: "Prohibir borrar la categoría mientras tenga artículos". Queda como S13, con
claves foráneas sin cascada y también para el atributo que una categoría declara: el motor ya guarda los
atributos antes que la categoría, así que la regla no le cambia el flujo.

L9. Corrección de T5 por un writer delegado: las dos claves foráneas, `foreignKeyViolation.ts` para
detectar el `23503` y las dos bajas traducidas a errores técnicos legibles; la baja del atributo también
se traduce en el adaptador de atributos. Pruebas nuevas en `postgresArticleParity.test.ts` y las
existentes de categoría ahora guardan los atributos que declaran. Verificación del agente sobre el árbol
final: `pnpm typecheck` limpio, `pnpm test` con 399 pruebas en 25 archivos, `prettier --check` limpio.

L10. Pendiente de decisión del dueño: cómo se commitea. El cambio son unos 2500 renglones nuevos entre
`src/postgres/`, `tests/integration/` y el documento, muy por encima del corte de 400 por unidad de
revisión, y el acuerdo del proyecto prohíbe commitear sin orden explícita.

L11. Orden del dueño: "Sí: commitear en cuatro unidades de trabajo". Quedaron cinco, porque el registro
del documento va en su propio commit, como en la entrega anterior: `450e8bf` (esquema, atributos y
categorías, con las claves foráneas de S13), `1516246` (artículos), `acdf7cd` (compatibilidades),
`8dcc0fc` (README y parity test) y el commit de este documento.

L12. Revisión nativa (lineage `review-9b72879ff786c905`, tier medium, lentes risk, resilience,
readability y reliability). El refutador confirmó dos hallazgos graves causados por el candidato y
quedaron corregidos:

- R3-001: la firma de compatibilidad ordenaba los pares plegados sin deduplicar, así que un objetivo con
  un par repetido daba otra firma y esquivaba el índice único. Ahora la firma es del conjunto. El
  guardián del dominio ya rechaza un atributo repetido en el objetivo, así que el hueco no era
  alcanzable por el agregado: la corrección es la garantía del almacén, que no puede depender de eso.
- R4-001: la lectura del artículo hacía cinco consultas sueltas sobre el pool, así que una escritura
  concurrente podía devolver una revisión vieja con listas nuevas. Ahora toda lectura corre en una
  transacción repetible de sólo lectura, y `findByVariantSku` lee el dueño y el artículo en la misma
  foto.

La corrección son 139 líneas de diff, dentro del presupuesto de 200. Verificación: `pnpm typecheck`
limpio, `pnpm test` con 399 pruebas en 25 archivos, `prettier --check` limpio.

L13. La revisión quedó trabada en `correction_required`. El `collectBinding` del plan de corrección está
atado al candidato revisado (`--target=sha256:8995…`), y en cuanto la corrección se commiteó el candidato
pasó a `sha256:d415b3…`: el capturador rechaza el binding como viejo (recibe `sha256:b89dd4b0…`, espera
`sha256:e125cfc0…`). El orden correcto es declarar el plan **antes** de tocar el árbol y aplicar la
corrección después; se hizo al revés y el plan quedó huérfano. Se probaron las dos formas que admite la
herramienta con el binding exacto del STATUS y no se insiste: reconstruir un binding opaco a mano está
prohibido. El código y su corrección están commiteados y verdes; lo que falta es el cierre de la
autoridad, que necesita decisión del dueño.

L14. Segundo hallazgo de la revisión nativa (lineage `review-48926ed1ddd7451c`), del mismo tipo que R4-001
pero en los otros dos adaptadores: categoría y compatibilidad también leían padre y listas por separado.
Queda como S14 y se resolvió extrayendo el patrón a `src/postgres/withinSnapshot.ts` y aplicándolo en los
tres. Cinco pruebas nuevas en `tests/integration/` interponen una escritura en el hueco de la primera
consulta y fallan sin la foto: categoría con nombre viejo y atributos nuevos, y enunciado borrado con
objetivo vacío (el caso que cambiaba include/exclude). Verificación: `pnpm typecheck` limpio, `pnpm test`
con 404 pruebas en 25 archivos, `prettier --check` limpio.

L15. El cierre de la revisión nativa no se pudo completar, y esta vez el diagnóstico está confirmado: el
`collectBinding` que emite STATUS para `correction_plan_required` es rechazado por la propia herramienta de
captura como viejo, con el árbol intacto y sin haber aplicado ninguna corrección (`recibido
sha256:15a7e42d…`, esperado `sha256:de3270e2…`). Pasó igual en las dos lineages: `review-9b72879ff786c905`
y `review-48926ed1ddd7451c`, las dos trabadas en `correction_required`. Reconstruir un binding opaco está
prohibido, así que no se insiste: es un defecto de la integración, no del candidato. Los hallazgos, en
cambio, eran reales y están corregidos.

L16. Tres revisiones pedidas por el dueño, un revisor por preocupación (seguridad, optimización y escritura
del código), y todo lo que encontraron quedó cerrado en T7-T9:

- Seguridad: `createSchema` podía vaciar el esquema `public` (aceptaba cualquier nombre y comprobaba el pool
  después del borrado). Ahora rechaza los esquemas del sistema y `public`, exige el prefijo `catalog_test_`
  o una confirmación explícita, verifica el `search_path` del pool antes de borrar y fija timeouts. Una
  transacción que no cierra limpia destruye la conexión en vez de devolverla sucia al pool.
- Optimización, todo medido: la firma en `jsonb` reventaba el techo del btree a ~30 pares (un alta que
  nunca entraba) y ahora se indexa por `sha256` con la firma exacta en el chequeo; los índices de orden
  pasan a `collate "C"` (página 1 de 100k: 45 ms → 0,04 ms); `findMatching` entra por el índice de pares
  (105 ms → 5 ms a 10k); `search` hace un solo conteo; se quitó un índice redundante y se agregaron los de
  las claves foráneas.
- Escritura: el adaptador de artículos se partió en lector y escritor (663 → 382 + 317 líneas), la
  transacción de escritura se extrajo, `pairKey` dejó de depender de un separador, y 12 pruebas nuevas
  cubren las carreras de traducción, la lectura bajo escritura concurrente, el reordenamiento en el update
  y los bordes que faltaban.

Desvíos aceptados y anotados: los errores tipados de dominio y aplicación siguen sin `cause` (aceptar
`ErrorOptions` obliga a tocar ambas jerarquías completas, fuera del alcance); y no se agregó el parámetro de
esquema opcional a los adaptadores, porque cubrirlo a medias daría una falsa sensación de aislamiento.

Verificación: `pnpm typecheck` limpio, `pnpm test` con 437 pruebas en 28 archivos, `prettier --check` limpio.
T7, T8 y T9 quedaron en un solo commit (`d6329e0`): las tres tandas se pisaban los mismos archivos y separarlas
después habría inventado un historial que no existió.

L17. Tercera ronda de revisión nativa (lineage `review-ad42a48b5f01138e`, 31 archivos, 4096 líneas). Los cuatro
revisores y el refutador dejaron un solo hallazgo, R4-001: el traductor de compatibilidades no mapeaba
`compatibilities_pkey`, así que dos altas simultáneas del mismo id devolvían el `23505` crudo en vez de
`COMPATIBILITY_ALREADY_EXISTS`. Esta vez el plan de corrección se declaró **antes** de tocar el árbol y fue
aceptado (10 líneas declaradas); la corrección son 5 y quedó en `8704f53`, con 437 pruebas verdes. Confirma
que el orden importa: el plan se declara antes del cambio, no después.

L18. La revisión quedó en `targeted_validation_required`: el validador dirigido sobre esa corrección no se
puede capturar. La herramienta rechaza el `collectBinding` que emite STATUS con dos formas distintas del
mismo binding (objeto y cadena, camelCase y snake_case) y espera siempre el mismo hash
(`sha256:9e702cbd…`), que no coincide con ninguno de los dos. Es el tercer slot afectado por lo mismo, tras el
plan de corrección de las dos lineages anteriores. No se reconstruye a mano: queda para el dueño.

L19. T10 cerró el último hallazgo del revisor de escritura: `InfrastructureError` como base de la capa, cuatro
códigos estables en el adaptador (`POSTGRES_CONSTRAINT`, `POSTGRES_SCHEMA_MISMATCH`,
`POSTGRES_STORE_INCONSISTENT`, `POSTGRES_TRANSACTION_CLOSE`), causa conservada en todas las traducciones y
`ErrorOptions` aceptado por `DomainError` y `ApplicationError` sin perder ni reordenar parámetros. Un nombre
de esquema inválido queda como `RangeError`: es un argumento del llamador, no una falla del almacén. Se agregó
el script `audit` (`pnpm audit --prod`, sin vulnerabilidades conocidas). Verificación: 445 pruebas en 28
archivos, `typecheck` y `prettier` limpios.

L20. La autoridad de revisión cerró: el dueño autorizó el reset, el proveedor ofreció **recuperar** en vez de
resetear (disposición `scope_changed`, sucesora `review-3685934532908098`), pero esa sucesora paró con
`lens_context_budget_exceeded`: 4537 líneas y 38 archivos ya no entran en el presupuesto del revisor. Su
continuación es revisar por mitades, así que la revisión se hizo sobre `5eb83b6..HEAD` (3059 líneas, 3 lentes:
risk, resilience, reliability) en la lineage `review-cd5d02ef148520fd`, que quedó **aprobada** y con la
autoridad quemada. Las lineages `review-9b72879ff786c905` y `review-48926ed1ddd7451c` quedan como historia:
sus hallazgos están corregidos en el árbol.

L21. Hallazgos informativos de esa revisión, todos no bloqueantes: (R3-001) `createSchema` destruía la conexión
aun cuando el rollback cerraba limpio —corregido, ahora vuelve al pool—; (R3-002) la prueba de inconsistencia
quitaba la clave foránea equivocada de `category_attributes`, porque la tabla tiene dos y tomaba la primera
—corregido, elige la del atributo—; (R3-003) `findByVariantSku` no tiene prueba de carrera como `findById` y
`search`: queda pendiente, es una sugerencia.

L22. T11 quedó con una medición incómoda y hay que decirla: las tuplas muertas por cada 1.000 updates bajan de
9.000 a 0, pero el tiempo por update **sube ~9%** (7,6 → 8,3 ms) por una sentencia más y el costo del
`on conflict`. La hipótesis de "15% más rápido" era del revisor y no se sostuvo al medir. Queda medido en
`/tmp` un prototipo alternativo (leer las tres listas tras el CAS y no escribir si son idénticas) que da ~22%
menos que la base: adoptarlo o no es decisión del dueño.

L23. R3-003 cerrado: prueba de carrera para `findByVariantSku` que cambia el sku justo después de resolver el
dueño. Se verificó que muerde rompiendo la foto a propósito (falla) y revirtiéndola (pasa).

L24. Decisión del dueño sobre el último punto: los ids quedan en `text`. Pasar las columnas a `uuid` obliga a
que el motor exija UUID como id, y hoy acepta cualquier texto no vacío (84 usos de ids como `"p-1"` sólo en las
pruebas de integración). La ganancia medida (2,8x en inserción, 3,5x en tamaño de índice a 100k filas) no
compensa romper ese contrato. Queda documentado en el README con los números, para revisitarlo si algún
despliegue llega a ese volumen con ids generados por el motor.

L25. Cambio de pedido del dueño, textual: "es que estaba el catalogo asi primero hasbun refactor del
codigo ennposgrees para uqe organices todo crea un calog db para lanpuerta de entrada y separa los schemas
enncsrpetas cada jno con sus index ontriger o view de ser necesario". Decisiones del cuestionario, textuales:

1. "una clase que se encarga de las coneccionesby los llamados paara tenrrlontodo agrupado"; 2) "Esquema real
   por dominio"; 3) ".sql fuente + .ts generado"; 4) "Nada nuevo por ahora". Reemplaza S2, S3, S5 y S16 de este
   documento y abre `esquemas-por-dominio.md`, que es la fuente de verdad desde acá.

L26. Entrega de `esquemas-por-dominio.md` verificada en esta rama: `pnpm generate:sql` deja el DDL al día,
`pnpm typecheck` pasa sin errores y `pnpm test` pasa entero (463 pruebas, 30 archivos) contra el PostgreSQL
18.6 local, con las nueve suites de integración abriendo el catálogo por `Catalog.open`. Dos cortes de
trabajo: `33d3701` (esquemas por dominio y reinicio) y `1c229ee` (puerta de entrada). No se probó otro
servidor ni otra versión de PostgreSQL.
