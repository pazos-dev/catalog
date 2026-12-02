# Reescritura del motor de catálogo

Rama `rewrite/engine-v2`. El motor anterior se borró entero y se reconstruye desde el dominio.
Cada concepto se entrega chico, con sus tests, y se ajusta de a un pedido del dueño.

## Specs

S1. **El dominio vive en `src/core/domain/<concepto>/`.** Corrección del dueño: "primero domain va
dentro de core". Nada de `src/domain/` suelto. Un solo salto de barrel: `src/index.ts` →
`core/domain/index.ts`. Tests espejados en `test/core/domain/<concepto>/`.

S2. **Se arranca por los conceptos, básico y simple.** Pedido: "vas hacr clasification primero
basico y simplie". Se entrega un agregado por vez, sin capas de aplicación alrededor.

S3. **`Attribute` es `id`, `name` y si crea variantes.** Aclaración del dueño: "no options no es
para opcinoes especificas es para decir si este atributo crea una nueva variante o no". Contrato:

- La entidad se llama `Attribute`, no `Classification`.
- Campos: `id`, `name`, `createsVariant` (por defecto `false`).
- `createsVariant: true` significa que cada valor de ese atributo abre una variante nueva del
  producto (`Color` sí, `Marca` no).
- No existe lista de opciones, ni `AttributeOption`, ni `declaresOption`, ni `findOption`.
- No hay invariante sobre el booleano: `createsVariant` no exige nada más.

S4. **Getter para todo, setter para casi nada.** Pedido: "loa get se lao demas atributos ? set no
porque los demas no se deben de poder cambiar". Contrato:

- `id`, `name` y `createsVariant` se leen por getter nativo sobre campo privado
  (`_id`, `_name`, `_createsVariant`); no son campos públicos `readonly`, porque `readonly` solo
  protege al compilador y en runtime `Reflect.set` los pisa.
- `id` y `name` son `private readonly` y no tienen setter.
- El único mutador de la entidad es `setCreatesVariant(boolean)`.
- `Category` sigue el mismo patrón y no tiene ningún mutador.

S5. **La categoría declara atributos.** `Category` guarda `attributeIds` y responde
`declaresAttribute(id)`. El vocabulario es `Attribute` en todo el motor: no queda `classification`
en la superficie pública.

S6. **Sin acoplamiento a persistencia.** Un puerto por agregado
(`AttributeRepository`, `CategoryRepository`); la implementación en memoria vive fuera del dominio,
en `src/infrastructure/`, y es la que habilita `catalog/in-memory`.

S7. **`Product` deduce sus atributos de la categoría.** Corrección del dueño: "la categoria tiene
los id de ateibutosnque debe tener. si producto le pasas los atributosnque va a tener not iene
sentido el deduco que atributos debe tener con los de category". Contrato:

- `Product` recibe `id`, `name`, la `Category` y los **valores** `{ attributeId, value }`. No recibe
  la lista de atributos: el motor la deduce de `category.attributeIds`.
- `attributes` expone exactamente un valor por cada atributo que declara la categoría, **en el orden
  en que la categoría los declara**, sin importar el orden en que llegaron los valores.
- `categoryId` se deriva de `category.id`.
- Rechaza: un valor para un atributo que la categoría no declara; un atributo declarado sin valor;
  un atributo repetido en la entrada; id, nombre, id de atributo o valor en blanco.
- Sin mutadores, igual que `Category`: para cambiarlo se construye otro.
- El producto fotografía los atributos de la categoría al construirse: si la categoría suma un
  atributo después, el producto ya guardado no lo tiene. Consecuencia registrada, no resuelta acá.
- Sin variantes, sin `sku`, sin repositorio todavía.

S8. **La capa de aplicación recibe valores, no ids.** Correcciones del dueño: "primero es mejor
uqe ya la cama de aplicacion comience a recibir como son los valores y no solo por nid y luejo ella
se maneja para pasarle por id al dominio. ejempmo hora categoria se le pasa id opcionar sino lo
genera. nombre y ateibutos ya los que se quiere 'marca' 'modelo' y el motor se encarga de verificar
si existen sino lo crea y guarda el nid y haybque optimizar estas haciendo llamas inecesarias".

- Vive en `src/core/application/category/`, con un `ApplicationError` base propio de la capa en
  `src/core/application/shared/applicationError.ts` y `newId()` en
  `src/core/application/shared/newId.ts`. El dominio no cambia.
- `CategoryCommands(categoryRepository, attributeRepository)` agrupa `create(input)`,
  `update(id, input)` y `remove(id)`.
- `create` recibe `{ id?: string; name: string; attributes?: readonly string[] }`.
  `id` es opcional: si no viene, lo genera el motor. `attributes` son **nombres** ("Marca",
  "Modelo"), nunca ids.
- `update(id, { name?, attributes? })` recibe nombres con la misma regla; lo omitido conserva el
  valor actual.
- **Resolver o crear.** El motor indexa los atributos existentes por nombre normalizado
  (`trim` + minúsculas): si el nombre ya existe reutiliza su id; si no, crea un `Attribute` con
  `newId()` y el nombre recortado, `createsVariant` en `false`, y lo deja **pendiente**. Los ids
  resueltos se devuelven sin repetir, en el orden pedido.
- **Optimización obligatoria.** Una sola lectura de atributos por comando —`findAll()` indexado en
  memoria—, sin un `findById` por atributo. Y si el id lo generó el motor, no se comprueba
  colisión: esa lectura solo se hace cuando el id vino del llamador. Cada nombre se normaliza
  **una sola vez** (nada de `trim` dos veces) y los ids se deduplican con `Set` conservando el
  orden, no con `includes` dentro del bucle.
- **Validar es del dominio, una sola vez.** Corrección del dueño: "en la capa de aplicacion de
  categori tienes repetidas comprobaciones inecesarias ... en ves de tener if pasarlo al guard y
  que se ejecute una ves". La aplicación **no** repite `CategoryGuard.validId`/`validName`: el
  constructor de `Category` corre sus guards una única vez sobre el estado completo. Para que un
  rechazo no deje escrituras sueltas, las escrituras se difieren: primero se resuelven los
  atributos en memoria, después se construye la `Category` (única validación) y recién entonces se
  guardan los atributos nuevos y, al final, la categoría.
- **Omitido es `undefined`, no `null`.** Un `null` no se toma como campo ausente: se propaga al
  dominio, que lo rechaza con `CATEGORY_INVALID`. `CategoryGuard.validId` y `validName`
  comprueban el tipo en runtime (`typeof`) porque el paquete se consume también desde JavaScript,
  y el caso de uso usa comparaciones explícitas con `undefined` en vez de `??`.
- Orden de los rechazos: (1) el id generado por el motor, o el que vino del llamador sin validar; (2) resolver nombres con una sola lectura, sin guardar nada; (3) construir la `Category`, que valida una sola vez; (4) recién ahí, si el id lo pidió el llamador, comprobar que no esté usado; (5) guardar los atributos nuevos y después la categoría. Un nombre de categoría o de atributo en blanco, un id nulo o en blanco no deja nada escrito y no consulta el repositorio: la respuesta no revela si el id existe.
- Sin transacciones: si falla la escritura de la categoría después de guardar atributos, esos
  atributos quedan. Consecuencia registrada, no resuelta acá.
- `ATTRIBUTE_NOT_FOUND` desaparece: con nombres, un atributo faltante ya no es error, se crea.
- `InMemoryCategoryRepository` e `InMemoryAttributeRepository` en `src/infrastructure/`, exportados
  por `catalog/in-memory`, para que los tests usen adaptadores reales y no mocks.

S9. **Los puertos son asíncronos.** Pregunta del dueño: "no deberia ser asincrono ? porque la final
nexesita esperar la respuesta del repository". Sí: los puertos de repositorio devuelven promesas y
los casos de uso son `async`. Contrato:

- `AttributeRepository` y `CategoryRepository`: todos sus métodos devuelven `Promise`. Las lecturas
  devuelven `Promise<Attribute | null>` y `Promise<readonly Attribute[]>`, las escrituras
  `Promise<void>`.
- `CategoryCommands.create`, `update` y `remove` son `async` y esperan cada llamada al puerto. Un
  adaptador real (SQL, archivo, HTTP) es la razón: un puerto sincrónico obliga a que todo adaptador
  viva en memoria y mete la forma del adaptador de prueba dentro del contrato.
- Los adaptadores en memoria siguen siendo los reales que usan los tests; solo devuelven promesas
  ya resueltas.
- Los tests esperan (`await`). El dominio no cambia: `Category` y `Attribute` siguen siendo
  sincrónicos porque no hacen E/S.

S10. **Consulta de categorías: búsqueda paginada.** El dueño eligió la opción "Con búsqueda y
paginación": "falta el consultarla pero eso es para query". Contrato:

- `CategoryQueries(categoryRepository)` con una sola operación de lectura:
  `search({ text?, page? })`. Sin mutaciones.
- Devuelve `{ items, total, offset, limit }`. `total` cuenta las categorías del mismo filtro, no la
  ventana devuelta. Una página más allá del total devuelve `items` vacío y `total` intacto; no es
  error.
- `limit` por defecto 20, válido entre 1 y 100. `offset` >= 0. Fuera de rango es error
  (`PAGE_INVALID`), nunca recorte silencioso.
- Orden por nombre sin distinguir mayúsculas ni acentos, con desempate final por `id` para que las
  páginas sean estables.
- `text` filtra por nombre, también sin mayúsculas ni acentos.
- **El filtro viaja al puerto.** `CategoryRepository` suma `search(filter)` y devuelve
  `{ items, total }` con `offset` y `limit` ya resueltos por la aplicación. No se lee todo y se
  filtra en memoria: con persistencia real el filtro y la ventana los resuelve el adaptador.
- `foldText` en `src/core/domain/shared/foldText.ts` (minúsculas + sin acentos) es la única regla de
  plegado, compartida por el filtro y por el orden.
- Devuelve entidades `Category`, sin DTO ni mapper: la lectura no cambia la forma del dato.
- Los atributos no se tocan: la consulta no los resuelve ni los crea.

## Tasks

| ID  | Specs  | Qué entrega                                                                           | Commit        |
| --- | ------ | ------------------------------------------------------------------------------------- | ------------- |
| T1  | S1-S2  | Borrado del motor viejo; `Attribute` y `Category` con getters; repo en memoria        | `5e14754`     |
| T2  | S5-S6  | Nombres coherentes (`attributeIds`), README real, `odd/` al día                       | `b967753`     |
| T3  | S7     | `Product` que deduce sus atributos de la categoría                                    | `58cd32e`     |
| T4a | S9     | Puertos de repositorio asíncronos (dominio intacto)                                   | `abcc6bc`     |
| T4b | S8     | Capa de aplicación de categoría: alta, baja y actualización; `search` en el puerto    | `d7614d3`     |
| T5  | S10    | Consulta de categorías: búsqueda paginada, `foldText` y README                        | `feb2ddf`     |
| T6  | S8-S10 | Sin comprobaciones repetidas: guards una sola vez, escritura diferida, `resolveBound` | `este commit` |
| T7  | S1-S6 | `package.json` verificado: script `demo` muerto eliminado, test que fija exports/scripts, README sin `./extensions` | `este commit` |

T4 se partió en dos unidades porque el cambio de contrato de los puertos (S9) se revisa
solo, sin la capa de aplicación encima. T4b trae el adaptador en memoria con `search`
porque los tests de comandos usan adaptadores reales y no mocks (S8).

## Log

L1. Pedido original: "a ver vamos por paprtes ahora mismo esta demasiadpc omplejo el motor y no loe
ntiendo. vamos hacerlo nuevo ppruqe has echo demaciada basura. creamos una rama borra todo y vamos
a trabajar en esa."

L2. Corrección de estructura y orden: "primero domain va dentro de core ... y vas hacr clasification
primero basico y simplie. una clase Ateinuto que va a tener id, nombre y opciones. y sus llamados".
El commit del reset se rechazó con un `git reset --soft`.

L3. Aclaración del tercer campo: "no options no es para opcinoes especificas es para decir si este
atributo crea una nueva variante o no".

L4. Acceso y mutabilidad: "ni como acceder a los atributos. ni como modificar si createvariant".
Se agregaron el puerto, la implementación en memoria y `setCreatesVariant`.

L5. "loa get se lao demas atributos ? set no porque los demas no se deben de poder cambiar".

L6. "puedes comitear hasta ahora. y a category le fatan los get tambien". Commit `5e14754`.

L7. "arregla lod e los nombres incoeresntes el readmee y los odd y comitealo". Este documento
reemplaza los dos `odd/tasks/*.md` que describían el motor borrado.

L8. "ahora vamos hacer producto primero nivel basico id categoria ateibutos nombre". Se entregó
`Product` con `id`, `name`, `categoryId` y `attributes`, sin variantes ni puerto.

L9. Corrección: "atiende la categoria tiene los id de ateibutosnque debe tener. si producto le
pasas los atributosnque va a tener not iene sentido el deduco que atributos debe tener con los de
category". El producto deja de recibir la lista de atributos: la deduce de la categoría.

L10. "comitea vamos hacer la capara de aplicacion basica por ahora. añadir categoria removerla y
actuañizarla". Se commiteó `Product` en `58cd32e` y se abrió la capa de aplicación de categoría.

L11. "hay que verificar si los id que se envian a categoria son id reales o eso le correspodne a
otra capa ? que crees?". Se respondió que corresponde a la capa de aplicación —depende del
repositorio, no es un invariante intrínseco— y el dueño aprobó: "bien añade esa regla".

L12. Corrección de fondo: "no no asi no aver vamos por aprte proqie tambien hay que twner en cue ta
la optimizacion. primero es mejor uqe ya la cama de aplicacion comience a recibir como son los
valores y no solo pornid y luejo ella se maneja para pasarle por id al dominio. ejempmo hora
categoria se le pasa id opcionar sino lo genera. nombre y ateibutos ya los que se quiere 'marca'
'modelo' y el lotor se encarga de verificar si existen sino lo crea y guarda elnid y haybque
optimizar estas haciendo llamas inecesarias". La aplicación pasa a recibir nombres, resuelve o crea
atributos con una sola lectura, y genera el id cuando no viene.

L13. "es ta bien solo falta optimizar un poco revisa que se puede optimizar por arriba veo que eres
redondante con el tema de normalize croe que estar normalizando de mas pero devisa de todos modos.
otra cosa no deberia ser asincrono ? porque la final nexesita esperar la respuesta del repository".
Se saca el `trim` doble, la deduplicación pasa a `Set` y los puertos y casos de uso pasan a promesas.

L14. "nbien ahora una categoria crea actualiza y borra falta el consultarla pero eso es para query. y
lor articulos no se tienen que tocar para nada es como se manipula de forma interna". Confirmado: no
hay ninguna operación pública de atributos. Para la consulta eligió "Con búsqueda y paginación".

L15. "en la capa de aplicacion de categori tienes repetidas comprobaciones inecesarias que s epueden
hacer una ves en ves de repetirlas tanto. y en ves de tene rifd pasarlo la guar y que se ejecute una
ves y listo". Se sacaron los guards repetidos de la capa de aplicación (ahora validan una sola vez,
en el constructor de `Category`), la normalización de nombres quedó en un único helper que devuelve
el nombre recortado y su clave, y las escrituras pasaron a diferirse hasta después de validar. En
`CategoryQueries`, `resolveLimit`/`resolveOffset` (misma forma repetida) se unificaron en
`resolveBound`.

L16. Evidencia de la revisión nativa `review-d57bbd41820ba210` (lentes risk, resilience,
reliability): cerró **escalada** con el hallazgo grave `R3-update-null-name` de causalidad
desconocida — el `??` de `update` tomaba `null` como campo omitido y conservaba el nombre anterior
en silencio —; `R4-001` quedó **refutado** ("probe unavailable on pi"). Corrección aplicada: `??`
reemplazado por comparación explícita con `undefined` en `name`, `id` y `attributes`, y
`CategoryGuard.validId`/`validName` comprueban el tipo en runtime. Tests nuevos: "rechaza un nombre
nulo en la actualización en vez de conservar el anterior" y "rechaza un id nulo en el alta en vez de
generarlo". El verificador independiente encontró además que una lista de atributos nula reventaba
con `TypeError` (antes se aceptaba en silencio): ahora `AttributeGuard.validNames` la rechaza con
`ATTRIBUTE_INVALID` antes de leer el puerto. Tests sumados para la atomicidad del camino de
actualización (atributo nuevo con nombre en blanco, dos atributos nuevos con nombre de categoría en
blanco) y para la lista nula.

L17. Pedido: "ok arregla eso que proponés". Los dos avisos no bloqueantes de la revisión aprobada
(`R1-001` riesgo y `R4-001` resiliencia: `availableId` consultaba el repositorio con el id del
llamador antes de validarlo, y un nombre en blanco con id existente delataba la existencia) se
cerraron **sin agregar un guard repetido**: la comprobación de colisión del id pasó a correr
**después** del constructor de `Category`. `availableId` se reemplazó por `ensureIdIsFree(requestedId)`,
que solo mira el repositorio cuando el id vino del llamador y la categoría ya validó. Tests: "rechaza
una entrada inválida sin consultar si el id existe" (con adaptador que cuenta `findById`) y "no revela
si el id existe cuando la entrada no es válida".

L18. Tercera revisión (`review-f1c42b32cb06f184`) aprobada, con dos avisos nuevos. `R1-001` era un
bug real: `create` volvía a leer `input.id` después del `await` de los atributos, así que un llamador
podía borrar el id mientras el caso de uso esperaba y saltear el chequeo de duplicado (pisando la
categoría existente). Corregido: `create` y `update` copian la entrada por destructuring **antes** de
la primera espera. Test: "no pierde la comprobación de id repetido si el llamador muta la entrada".
`R4-001` se acepta como costo deliberado: al comprobar la colisión después de validar, un alta con id
repetido lee el puerto de atributos antes de fallar; invertirlo reabriría el oráculo de existencia
que cerró `R1-001` de la revisión anterior.

L19. "bien pkage json". El export `./extensions` ya no estaba en `package.json` (solo sobrevivía en el
README y en la memoria): se borró la viñeta falsa. Lo que sí estaba roto era el script `demo`
(`tsc && node dist/app.js` sin `src/app.ts`): eliminado. Test nuevo `test/packageExports.test.ts`
fija que cada destino de `exports` tenga su fuente en `src/`, que las subrutas publicadas sean solo
`"."` y `"./in-memory"`, y que cada script que ejecuta `dist/<x>.js` tenga `src/<x>.ts`.
Verificación funcional: build a `dist/`, smoke test desde un consumidor temporal
(`catalog` + `catalog/in-memory`: alta, consulta y `Product`) y `npm pack --dry-run` con 118
entradas, solo `dist/`, `README.md` y `package.json`.
