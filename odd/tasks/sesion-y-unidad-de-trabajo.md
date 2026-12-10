# Sesión y unidad de trabajo del adaptador Postgres

Issue #2 (`pazos-dev/catalog`), rama `rewrite/engine-v2`. El adaptador deja de abrir una conexión y una
transacción por operación: pasa a tener una sesión propia —pool más `AsyncLocalStorage`, como inventario— que
los repositorios respetan y que puede ser la de otro motor. Así catálogo e inventario, en la misma base,
escriben en la misma transacción y leen la misma foto.

## Specs

S1. **Sesión propia con transacción ambiente.** `PostgresSession` envuelve el pool y guarda en
`AsyncLocalStorage` la transacción abierta: `query()` usa el cliente ambiente y, cuando no hay transacción,
abre una corta. `transaction(isolation, work)` abre una si no hay y **se une** a la que existe si la hay, sin
`SAVEPOINT`: una falla anidada revierte la transacción entera, igual que en inventario. Decisión del dueño:
"como ya tiene inventario".

S2. **Los repositorios y las consultas van por la sesión.** Ningún adaptador toca el pool: las escrituras
piden `session.transaction` y las lecturas `session.snapshot` (`repeatable read`, `read only`). El cambio no
toca ni una sentencia SQL.

S3. **El motor no gana un puerto UnitOfWork.** La unidad de trabajo vive en el adaptador —
`Catalog.transaction(work)`— porque el motor no coordina agregados entre sí: el consumidor ya llama
`removeForArticle` antes de borrar. Inventario tiene el puerto porque su aplicación sí guarda varios agregados
en una operación. Es una decisión, no una omisión.

S4. **La sesión garantiza su `search_path`.** Cada transacción que la sesión abre fija
`set local search_path` con los cuatro esquemas del catálogo primero y, después, los extras del llamador
(`public`, lo que use inventario). Así los nombres sin calificar del adaptador resuelven al catálogo aunque el
pool sea de un sistema que tiene una tabla homónima en `public`.

S5. **La sesión puede ser ajena.** `Catalog.withSession(sesión)` acepta cualquier objeto que cumpla el
contrato `SqlSession` (`query` y `transaction`), incluida una envoltura de tres métodos sobre la sesión de
inventario; entonces las escrituras del catálogo caen en la transacción del host. En una sesión ajena el
catálogo no toca el `search_path`, no reinicia esquemas y no presta pool: eso es de quien la abrió.
`Catalog.open` y `Catalog.withPool` arman una sesión propia.

S6. **`close()` cierra sólo lo que abrió.** `open` cierra su pool; `withPool` y `withSession` no tocan el
recurso del llamador; cerrar dos veces no hace nada.

S7. **La atomicidad se prueba, no se supone.** Con dos puertos del catálogo en una misma transacción: el
rollback deja los dos sin cambios y el commit guarda los dos. Dos sesiones no ven lo que la otra no commiteó.
Una sesión cuyo pool resuelve `public` primero sigue leyendo las tablas del catálogo.

S8. **La apertura a la base vive en un solo lugar.** `PostgresSession.open({ connectionString, poolSize,
searchPath })` abre el pool, fija el `search_path` y `close()` cierra sólo ese pool;
`catalogSearchPath(base, extras)` compone la lista con la familia del catálogo primero. Un host —el back en
NestJS— abre una sesión, la reparte con `Catalog.withSession` y la cierra al apagar. **Una sesión sirve a un
catálogo y a los motores cuyas tablas tengan otros nombres**: los nombres sin calificar resuelven al primer
esquema del `search_path`, así que dos catálogos sobre una misma sesión escribirían en la misma tabla y cada
uno necesita la suya. Decisión del dueño: "dejalo listo para eso".

S14. **Las consultas nombran el esquema; ninguna depende del `search_path`.** Cada sentencia del adaptador
califica su tabla con el esquema del catálogo —`catalog_articles.articles`— y los nombres de esquema se validan
una sola vez, al construir el adaptador. El `search_path` queda sólo para el DDL del reinicio, que se aplica
dentro del esquema nuevo. Consecuencia directa: **dos catálogos pueden compartir una sesión**, porque el
esquema es un dato de la operación y no un estado de la conexión; es lo que habilita el multiempresa con un
solo pool. Decisión del dueño, textual: "Yo preferiría consultas con nombres de esquema explícitos,
especialmente pensando en un futuro SaaS multiempresa". Deroga el límite de S8 y la mitad de S4: la sesión deja
de necesitar el `search_path` para resolver nombres, aunque conserva la opción por compatibilidad.

## Tasks

Corte 1, `c228e62`, "feat(postgres): give the adapter a session with an ambient transaction":

- T1 — `PostgresSession` y el contrato `SqlSession`, con el `search_path` fijado por transacción. S1, S4.
- T2 — Repositorios y consultas por la sesión; `withinTransaction` y `withinSnapshot` pasan a ser la sesión.
  S2.

Corte 2, `3541843`, "feat(postgres): open, borrow or share the catalog session":

- T3 — `Catalog.open` / `withPool` / `withSession` / `transaction` / `close`, y `diagnoseRows` para el
  diagnóstico posterior a un rechazo. S3, S5, S6.
- T4 — Pruebas de atomicidad, aislamiento y `search_path`; README y este documento. S7.

Corte 5 — las consultas calificadas (S14):

- T6 — `catalogSchemasOf` más las sentencias calificadas en los ocho archivos del adaptador, `Catalog` y
  `Postgres` pasando los esquemas, y la prueba de dos catálogos en una sesión. Commit: `d114ea4`.

Corte 4 — la apertura para el host (S8):

- T5 — `PostgresSession.open` / `close` con dueño del pool, `catalogSearchPath` y la prueba de una sesión
  del host sirviendo a un catálogo con `public` alcanzable.

Corte 3, `56bf7f0`, "test(postgres): pin two concurrent transactions of one catalog apart":

- T4 (segunda mitad) — Dos transacciones concurrentes sobre la misma instancia de `Catalog` corren en clientes
  distintos y no se ven; una transacción fallida y un rechazo traducido devuelven las conexiones al pool. S7.

## Log

L1. Pedido del dueño, textual: "duda importante si yo quiero usar mi motor yasea este o el de inventario. qu3
pasa si ya es un sistema echo con su propia bd".

L2. Pedido del dueño, textual: "si comonyabtiene inventario pero nates una ultima consulta. si yo haora abro mi
motor de catalogo inventario ponele otromas las db que existen si hago una consulta que implique vsrias que
pasa porque digamos que tengo db separadas una para onventario un para cstalogo etc ahi no hay problema pero si
tengo una mismabd y tengo la parte de catalogo y lamparte de inventario que pasa ? porque la usar cada motor va
abrir una coneccion".

L3. Autorización del dueño, textual: "dlae hazle eso", sobre la propuesta de dos cortes: (1) la sesión y que
los repositorios la respeten, (2) la prueba de atomicidad catálogo más inventario contra la misma base y el
ajuste de esquemas en el `search_path`.

L4. Alcance y decisiones de esta entrega: el `unitOfWork` queda como `Catalog.transaction` en el adaptador y
no como puerto del motor (S3); el `search_path` lo fija la sesión en cada transacción en vez de depender de
cómo se armó el pool, que es lo que hoy hace frágil a `withPool` (S4); la sesión ajena se acepta por contrato
estructural `SqlSession`, sin que el catálogo dependa del paquete de inventario (S5).

L5. Lo que encontraron las pruebas del corte 2: después de una violación de restricción dentro de una
transacción ajena, esa transacción queda **abortada**, así que el `select` de diagnóstico del traductor fallaba
y el error crudo del driver se escapaba en vez del rechazo nombrado. Se corrigió con `diagnoseRows`: si el
diagnóstico no puede leer, el rechazo se nombra con el dato que ya se tiene y el error original sigue como
causa. Con la transacción propia del catálogo el `rollback` ya ocurrió y la lectura funciona como antes. Queda
una prueba que lo fija.

L6. Decisiones de la entrega: `Catalog.withPool` pasó a recibir opciones (`{ catalogName, searchPath }`) y sigue
aceptando el nombre suelto por compatibilidad; la sesión propia es una por catálogo y la comparten los cuatro
adaptadores; `Postgres.*` sigue armando una sesión por adaptador sobre el pool que recibe, que es lo que
esperaba quien ya configuraba el `search_path` del pool.

L7. Lo que se aprendió al armar el corte 4: la sesión del host sirve a **un** catálogo. El adaptador usa
nombres sin calificar —`select … from attributes`— y el `search_path` resuelve al primer esquema que tenga esa
tabla, así que dos catálogos sobre una sesión escriben los dos en la familia del primero. Se probó y se vio: el
segundo catálogo no encontraba su propio atributo. Lo que sí funciona es el caso que importa: un catálogo más
los otros motores (inventario, workflow) en la misma sesión, porque sus tablas se llaman distinto. Queda
documentado como límite, con la salida si algún día se quiere multi-catálogo en una sesión: calificar las
tablas del adaptador.

L8. Lo que se corrige en el corte 5: S8 dejaba como límite que una sesión sirve a un catálogo, porque los
nombres sin calificar resuelven al primer esquema del `search_path`. El dueño prefiere nombres de esquema
explícitos pensando en un SaaS multiempresa, donde el inquilino tiene que ser un dato de la operación y no un
estado de la conexión. El DDL no cambia: sigue sin calificar porque `createSchema` lo aplica adentro del esquema
recién creado, y los `.sql` no dependen del runtime.
