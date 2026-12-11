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

S21. **La unicidad de sku la garantiza el adaptador (R1-001).** Decisión del dueño: opción A. El motor
no puede garantizar unicidad cruzada entre artículos sin estado compartido, y el puerto ya promete por
escrito que "un adaptador real lo refuerza con un índice único". Hoy el adaptador en memoria no lo
hace, así que el contrato es falso y dos `create` concurrentes pueden guardar el mismo sku. Contrato:

- El error de unicidad es de **dominio**: `SkuAlreadyExistsError` (`SKU_ALREADY_EXISTS`) pasa a
  `src/core/domain/article/articleErrors.ts`, para que un adaptador pueda lanzarlo sin importar la capa
  de aplicación. `src/core/application/article/index.ts` lo reexporta: el `code` y la superficie
  pública no cambian.
- `ArticleRepository.save` documenta que puede rechazar con ese error cuando un sku ya pertenece a
  **otro** artículo. Los skus del propio artículo no cuentan: en `update` se reemplaza el juego
  completo y siguen existiendo mientras se guarda.
- `InMemoryArticleRepository` mantiene un índice `sku → id de artículo`, lo refresca en `save`
  liberando los skus que el artículo dejó de usar, y lo libera en `remove`.
- `ArticleCommands` deja de pre-chequear: `ensureSkusAreFree` se elimina junto con su lectura por sku.
  Un sku repetido lo rechaza el adaptador en `save`, antes de escribir. Un sku repetido **dentro del
  mismo artículo** sigue siendo `ARTICLE_INVALID` por `ArticleGuard.distinctSkus`: esa regla no se
  muda.
- Tests: dos altas concurrentes del mismo sku (promesas en vuelo simultáneas) dejan exactamente un
  artículo guardado, la otra rechaza con `SKU_ALREADY_EXISTS`, y un alta posterior con ese mismo sku
  también rechaza. `update` que reusa sus propios skus no falla. `remove` libera el sku para un alta
  posterior.

S22. **La colisión de id la rechaza el adaptador.** Mismo reparto que el sku en S21. Hoy
`ensureIdIsFree` pregunta si el id existe y guarda después: entre la lectura y la escritura el control
cede en el `await`, así que dos altas concurrentes del mismo id pasan las dos y la segunda **pisa** la
primera sin error, porque el adaptador hace `Map.set`. Contrato:

- El puerto reemplaza `save(article)` por dos operaciones con intención: `insert(article)` rechaza con
  `ArticleAlreadyExistsError` si el id ya está, y `update(article)` rechaza con
  `ArticleNotFoundError` si el id no está. Las dos mantienen el refuerzo de unicidad de sku de S21.
- El adaptador en memoria verifica y escribe **sin `await` en el medio**: el par completo corre en el
  mismo tick, igual que el chequeo de sku.
- `ArticleCommands.create` usa `insert` y pierde `ensureIdIsFree`. `update` sigue leyendo el artículo
  actual, porque lo necesita para conservar lo omitido, y escribe con `update`.
- Tests: dos altas concurrentes del mismo id dejan exactamente un artículo, la otra rechaza con
  `ARTICLE_ALREADY_EXISTS` y lo guardado es el de la ganadora; un alta posterior con ese id también
  rechaza; `update` sobre un id ausente rechaza con `ARTICLE_NOT_FOUND` desde el adaptador.
- Decisión del dueño (B): los dos errores **siguen viviendo en la capa de aplicación** y el adaptador
  los importa para lanzarlos. Se acepta que infraestructura dependa de aplicación para esos dos
  errores antes que romper la jerarquía pública por segunda vez. Costo asumido: el puerto documenta la
  intención por `code`, no por tipo, porque el dominio no puede nombrar un error de aplicación.

S23. **Alta idempotente por contenido.** Pedido del dueño: un reintento del mismo alta no puede fallar
ni duplicar. Contrato:

- `create` con id explícito: si el id ya existe y el contenido **representa la misma request**,
  devuelve el artículo guardado sin escribir nada. Si el id existe y el contenido difiere, sigue siendo
  `ArticleAlreadyExistsError`. Sin id no aplica: cada llamada es un artículo nuevo.
- "Misma request" compara lo que el llamador informó, no lo que el motor generó: nombre, categoría, los
  valores del artículo y los valores de cada variante, por **nombre de atributo** y como multiconjunto.
  El id y el sku de una variante se comparan **solo si el input los informó**: un sku generado en el
  alta anterior nunca se compara contra el generado en el reintento. Sin esa regla, todo reintento
  daría conflicto, porque el motor genera ids y skus nuevos en cada llamada.
- La comparación vive en la capa de aplicación, que es la que conoce los nombres de atributo:
  `src/core/application/article/articleIdempotency.ts`, con un predicado que recibe el artículo
  guardado, el construido y el input.
- Límite declarado: dos altas **simultáneas** e idénticas no son idempotentes entre sí; una gana y la
  otra recibe `ARTICLE_ALREADY_EXISTS`. La idempotencia cubre reintentos, que es el caso real; la
  garantía dura la sigue dando `insert`.
- Tests: un reintento idéntico devuelve el guardado, el repositorio no recibe escritura y el catálogo
  queda igual; lo devuelto es el guardado, no un objeto nuevo; mismo id con otro nombre es
  `ARTICLE_ALREADY_EXISTS`; mismo id con otro valor de atributo también; mismas variantes sin sku
  informado es idempotente; mismo id con skus informados distintos es `ARTICLE_ALREADY_EXISTS`.

## Tasks

| ID                                                                                      | Specs   | Qué entrega                                                                                                                             | Commit              |
| --------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| T1                                                                                      | S1-S2   | Borrado del motor viejo; `Attribute` y `Category` con getters; repo en memoria                                                          | `5e14754`           |
| T2                                                                                      | S5-S6   | Nombres coherentes (`attributeIds`), README real, `odd/` al día                                                                         | `b967753`           |
| T3                                                                                      | S7      | `Product` que deduce sus atributos de la categoría                                                                                      | `58cd32e`           |
| T4a                                                                                     | S9      | Puertos de repositorio asíncronos (dominio intacto)                                                                                     | `abcc6bc`           |
| T4b                                                                                     | S8      | Capa de aplicación de categoría: alta, baja y actualización; `search` en el puerto                                                      | `d7614d3`           |
| T5                                                                                      | S10     | Consulta de categorías: búsqueda paginada, `foldText` y README                                                                          | `feb2ddf`           |
| T6                                                                                      | S8-S10  | Sin comprobaciones repetidas: guards una sola vez, escritura diferida, `resolveBound`                                                   | `este commit`       |
| T7                                                                                      | S1-S6   | `package.json` verificado: script `demo` muerto eliminado, test que fija exports/scripts, README sin `./extensions`                     | `este commit`       |
| T8                                                                                      | S11-S13 | Capa de aplicación de producto: puerto y adaptador, comandos y consulta paginada                                                        | `3666edd..14fd21a`  |
| T9                                                                                      | S14     | La consulta de producto informa el total del catálogo, aparte del total del filtro                                                      | `2091d5f`           |
| T10                                                                                     | S15     | Rename completo: `Product` → `Article`, codigos, barrels y tests, sin alias                                                             | `f234f25`+`16c5147` |
| T11                                                                                     | S16-S20 | Variantes en el Article: type derivado, sku unico, variante base y comandos                                                             | `45edcbf`+`bc20078` |
| T12                                                                                     | S21     | Unicidad de sku en el adaptador: error al dominio, indice `sku → id` y sin pre-chequeo en el motor                                      | `dc5cdc4`           |
| T13                                                                                     | S22     | La colision de id la rechaza el adaptador: `insert`/`update` en el puerto y sin `ensureIdIsFree`                                        | `8d545e4`           |
| T14                                                                                     | S23     | Alta idempotente por contenido: reintento identico devuelve el guardado, contenido distinto sigue siendo error                          | `0ff0cbd`           |
| T15                                                                                     | S20     | `update` conserva la identidad de la variante: id obligatorio para actualizar, `VARIANT_NOT_FOUND` si es ajena, sin regenerar id ni sku | `acdf177`           |
| T4 se partió en dos unidades porque el cambio de contrato de los puertos (S9) se revisa |
| solo, sin la capa de aplicación encima. T4b trae el adaptador en memoria con `search`   |
| porque los tests de comandos usan adaptadores reales y no mocks (S8).                   |

S11. **Puerto de producto y adaptador en memoria.** El producto deja de ser un agregado suelto:
tiene puerto, igual que la categoría y el atributo. Contrato:

- `ProductRepository` en `src/core/domain/product/productRepository.ts`, asíncrono como los otros
  (S9): `findById(id)`, `save(product)`, `remove(id)` y `search(filter)`.
- `ProductFilter` y `ProductPage` en `src/core/domain/product/productQuery.ts`, con la misma forma
  que los de categoría: el filtro lleva `text?` y la ventana ya resuelta (`offset`, `limit`); la
  página devuelve `items` y `total` del mismo filtro.
- `InMemoryProductRepository` en `src/infrastructure/`, exportado por `catalog/in-memory`. El
  adaptador resuelve filtro, orden y ventana: filtra por nombre con `foldText`, ordena por nombre
  plegado con desempate por `id` y devuelve la ventana pedida con el total completo.

S12. **Capa de aplicación de producto: alta, actualización y baja.** Pedido: "ahora toca hacer la
capa de aplicacion de product". Contrato:

- `ProductCommands(productRepository, categoryRepository, attributeRepository)` en
  `src/core/application/product/productCommands.ts`, con `create(input)`, `update(id, input)` y
  `remove(id)`. Errores propios en `productErrors.ts`: `ProductNotFoundError`
  (`PRODUCT_NOT_FOUND`) y `AttributeNotFoundError` (`ATTRIBUTE_NOT_FOUND`), ambos
  `ApplicationError`.
- `create({ id?, name, categoryId, values? })`. `id` opcional: si no viene lo genera el motor.
  `categoryId` es un **id**, no un nombre: el nombre no es único ni estable (`docs/issues/002`).
  Si la categoría no existe, `CATEGORY_NOT_FOUND`.
- `values` es una lista de `{ attribute, value }` donde `attribute` es un **nombre** ("Marca"), no
  un id: la aplicación lo resuelve al id del atributo con **una sola lectura** de
  `attributeRepository.findAll()`, indexado por nombre normalizado. La normalización (`trim` +
  minúsculas) sale de un único helper compartido, extraído a
  `src/core/application/shared/normalizeName.ts` y usado también por categoría: no se duplica.
- **No crea atributos.** Los atributos son internos al motor (L14). Un nombre que no corresponde a
  ningún atributo existente es `ATTRIBUTE_NOT_FOUND`. Un atributo que existe pero que la categoría
  no declara, un atributo declarado sin valor o uno repetido los rechaza el dominio con
  `PRODUCT_INVALID`: la aplicación no duplica esas reglas.
- `update(id, { name?, values?, categoryId? })`. Lo omitido conserva su valor actual. `values`
  reemplaza el juego completo de valores. `categoryId` muda el producto de categoría: la nueva
  categoría tiene que declarar los atributos que el producto usa, y eso lo valida el dominio al
  construir el producto nuevo; si faltan valores para los atributos que la nueva categoría declara,
  también lo rechaza el dominio. Sin valores nuevos, el cambio de categoría solo pasa si la nueva
  declara exactamente los atributos que el producto ya tiene.
- Mismas reglas transversales que categoría (S8 L16/L17): la entrada se copia por destructuring
  **antes** de la primera espera; `undefined` es "omitido" y `null` se rechaza con el error del
  dominio (`PRODUCT_INVALID`), nunca se toma como omitido; `ProductGuard.validId` y `validName`
  comprueban el tipo en runtime, como los guards de categoría y atributo.
- Sin escrituras si algo no valida: se resuelve todo en memoria, se construye el `Product` (única
  validación) y recién entonces se guarda.

S13. **Consulta de productos: búsqueda paginada.** Mismo contrato que las categorías (S10), sobre el
puerto de producto:

- `ProductQueries(productRepository)` con una sola operación, `search({ text?, page? })`, sin
  mutaciones, que devuelve `{ items, total, offset, limit }` con entidades `Product`, sin DTO.
- `limit` por defecto 20 y válido entre 1 y 100; `offset` >= 0; fuera de rango es `PAGE_INVALID`,
  nunca recorte silencioso. Una página más allá del total devuelve `items` vacío con `total`
  intacto.
- El filtro y la ventana viajan al puerto. `foldText` es la única regla de plegado, y el desempate
  final es por `id`.
- No resuelve ni lee categorías ni atributos. Desde `odd/tasks/compatibilidad.md` S24 la
  consulta de artículo sí puede leer el puerto de compatibilidad, y sólo cuando el llamador pide
  las compatibilidades; sin ese pedido la lectura no toca los otros puertos.

S14. **La consulta de producto informa el total del catálogo.** Pedido: "debe de devolver tbien la
cantidad de productos que hay entotal". Contrato:

- `ProductPage` (dominio) y `ProductSearchResult` (aplicación) suman `catalogTotal`: cuántos productos
  hay en el catálogo **sin** aplicar el filtro.
- `total` no cambia de significado: sigue siendo el total de coincidencias del filtro, el que sirve
  para paginar. Sin `text`, `catalogTotal` y `total` coinciden.
- El adaptador en memoria lo resuelve con el tamaño del almacén; un adaptador real usaría un
  `COUNT(*)` sin `WHERE`.
- Solo producto: la consulta de categoría no lo incorpora porque no se pidió.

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

L20. "ahora toca hacer la capa de aplicacion de product". Decisiones del dueño para esta entrega:
alcance "Comandos + consulta paginada"; los valores llegan "Por nombre de atributo ("Marca":
"Samsung")"; la actualización es "Nombre, valores y categoría". La categoría se referencia por id
(nombre no único ni estable, `docs/issues/002`), y los nombres de atributo no crean atributos.

L21. T8 entregado por el writer (`gentle-ai-worker`), con RED/GREEN por regla: puerto `ProductRepository`
y consulta paginada (S11, S13), `ProductCommands` con valores por nombre de atributo y categoría por id
(S12), `PRODUCT_NOT_FOUND`, `ATTRIBUTE_NOT_FOUND` y `PRODUCT_ALREADY_EXISTS`. Extracciones a
`src/core/application/shared/`: `normalizeName` (usado por categoría y producto) y
`resolvePage`/`InvalidPageError` (usados por ambas consultas), con verificación diferencial de
categoría contra `HEAD` (58 campos idénticos). Hueco que el writer marcó y se cerró: un alta con id
repetido **pisaba** el producto existente; ahora `PRODUCT_ALREADY_EXISTS`, comprobado después del
constructor (misma regla que categoría). Registrado sin resolver: un `categoryId` nulo llega al
puerto y da `CATEGORY_NOT_FOUND` (igual que `existing(id)` en categoría, sin chequeo de tipo en el
handle); y `update` sin `categoryId` vuelve a leer la categoría actual, así que un renombre falla si
esa categoría sumó un atributo después (consecuencia de la foto de S7).

L22. Decisión del dueño sobre los dos huecos que dejó T8, sin cambio de comportamiento: un
`categoryId` que no es texto se sigue tratando como inexistente (`CATEGORY_NOT_FOUND`, ya fijado por
`rechaza una categoría nula como inexistente`), y el renombre se revalida contra la categoría actual,
así que falla con `PRODUCT_INVALID` si esa categoría sumó un atributo después. Lo segundo se fija con
el test de caracterización `rechaza el renombre cuando la categoría sumó un atributo después` y las
dos decisiones quedan comentadas en `productCommands.ts` para que no se "corrijan" por accidente.

L23. T8 cierra en `14fd21a`: test de caracterización del renombre y las dos decisiones comentadas en
el código. Fuera del alcance del motor, `ed8905b` optimiza `skills/pragmatic-engineering/`: una sola
fuente para la política de guards/rules y dos referencias alineadas con convenciones ya decididas.
Frontera de entrega: la rama acumula ~13k líneas contra `main` porque la reescritura borró el motor
anterior entero; es una sola unidad de revisión y la forma de publicarla (un PR de reescritura o
slices encadenados) se decide al publicar, no antes.

L24. "que por cierto debe de devolver tbien la cantidad de productos que hay en total". Aclarado
contra el contrato vigente: `total` ya existía y cuenta las coincidencias del filtro. Decisión del
dueño: conservarlo así y sumar `catalogTotal` con el catálogo completo (S14, T9). Unificación del
contrato de búsqueda con categoría: descartada por ahora, toca `category` y no se pidió.

L25. Dictado del dueño para las variantes, textual: "la varinate vive en producto. es un arreglo
dentro de prouct. product varian va a tener sus atributos que son los que crean variantes. las
variantes tienen sku. y añadele tipo al product y cmabia produc por Article es mas generico.
volviendo con variantes la variante tiene su atributes id name y sku propios en un inicio. como sabe
el motornque es una variante mediate ateibutevariant si esta en true. tambien tiene uqe ser
inteligente en create article si se recibe un articulo que es variante lo debe identificar y hacer su
variante. ppr defecto todo producto tiene al menos una variante."

S15. **`Product` pasa a llamarse `Article` en todo el paquete.** Pedido: "añadele tipo al product y
cmabia produc por Article es mas generico". Decisión del dueño: "Todo el paquete: Article de punta a
punta". Contrato:

- Entidad `Article` en `src/core/domain/article/`; `product/` deja de existir y los tests se espejan
  en `test/core/domain/article/`.
- Rename completo, sin alias: `ArticleRepository`, `ArticleCommands`, `ArticleQueries`,
  `ArticleFilter`, `ArticlePage`, `ArticleGuard`, `ArticleSearch*`, `InMemoryArticleRepository`, y
  todo lo que exportan los barrels de `catalog` y `catalog/in-memory`.
- Códigos de error: `PRODUCT_NOT_FOUND` → `ARTICLE_NOT_FOUND`, `PRODUCT_ALREADY_EXISTS` →
  `ARTICLE_ALREADY_EXISTS`, `PRODUCT_INVALID` → `ARTICLE_INVALID`.
- README y `docs/` actualizados; no sobrevive ninguna mención a `Product` en la superficie pública.
- Ruptura deliberada de contrato (item 3), decidida por el dueño.

S16. **`Article.type` derivado.** Pedido: "añadele tipo al product". Decisión del dueño: "Derivado:
simple o variable". Contrato:

- `ArticleType = "simple" | "variable"`.
- Lo calcula el motor al construir: `variable` si la categoría declara al menos un atributo con
  `createsVariant: true`; `simple` en caso contrario.
- No se informa en la entrada y no tiene mutador: se lee por getter.

S17. **La variante vive en el Article.** Pedido: "la varinate vive en producto. es un arreglo dentro
de prouct". Contrato:

- `ArticleVariant` en `src/core/domain/article/articleVariant.ts`: `id`, `name`, `sku` y
  `attributes`.
- `Article` guarda `variants` como arreglo congelado y nunca vacío.
- Los valores se reparten por `Attribute.createsVariant`: el `Article` guarda los de atributos que no
  crean variante y cada variante guarda los de atributos que sí, uno por atributo y en el orden de
  la categoría.
- `id`, `name` y `sku` de la variante son opcionales en la entrada: "si no lo recibe lo genera" el
  motor.

S18. **Sku único en el catálogo.** Pedido: "las variantes tienen sku". Decisión del dueño: "Solo
variantes, sku único en todo el catálogo". Contrato:

- `Article` no tiene sku propio; el identificador comercial vive en cada variante, también en la
  única variante de un artículo simple.
- `ArticleVariant.sku` no puede estar vacío y no se repite dentro del mismo artículo (dominio).
- Único en el catálogo: la aplicación consulta `ArticleRepository.findByVariantSku(sku)`; si devuelve
  un artículo que no es el que se está guardando, `SKU_ALREADY_EXISTS`. En `update` se excluye el
  propio artículo, cuyos sku siguen existiendo mientras se reemplaza el juego.

S19. **Variante base automática.** Pedido: "ppr defecto todo producto tiene al menos una variante".
Decisión del dueño: "Automática: hereda el nombre del artículo". Contrato:

- Sin atributos que creen variante, el motor crea una: id generado, `name` igual al nombre del
  artículo, `sku` generado y `attributes` vacío.
- Con atributos que crean variante, el consumidor informa las variantes. Ninguna es
  `ARTICLE_INVALID`: no se inventan combinaciones.

S20. **`create` completa variantes y `update` conserva su identidad.** Pedido original: "tiene uqe ser
inteligente en create article si se recibe un articulo que es variante lo debe identificar y hacer su
variante". Correcciones del dueño sobre la actualización: "el update cuando se actualiza un producto
con variante se debe mover no borrar y crear" y "estricto se manda id de lo que se va actualizar
obligado". Contrato:

- `create({ id?, name, categoryId, values?, variants? })` y `update(id, { name?, categoryId?, values?,
variants? })`; lo omitido conserva su valor actual.
- `variants` es `[{ id?, sku?, name?, values?: [{ attribute, value }] }]` con `attribute` por
  **nombre**, igual que en `values`: una sola lectura del puerto de atributos para ambos.
- En el alta el motor completa lo que falta: id, nombre y sku de cada variante.
- En la actualización la identidad se conserva: la variante informada **con `id`** es la que ya existe
  y mantiene su id, y conserva su nombre y su sku salvo que se informen; la informada **sin `id`** es
  nueva y el motor le genera id y, si falta, sku. Un `id` que no pertenece al artículo se rechaza con
  `VARIANT_NOT_FOUND`: el llamador no inventa identidades.
- Las variantes guardadas que no se informan se quitan: la lista informada fija el juego resultante.
- Un id de variante no se revalida en la actualización: si existía, ya estaba; la unicidad la
  garantiza el almacén (S9 de `odd/tasks/actualizacion-optimista.md`).
- El motor decide qué es de variante por `Attribute.createsVariant`: un valor de atributo de variante
  informado en `values` (nivel artículo) es `ARTICLE_INVALID`, y un valor de atributo fijo dentro de
  una variante también.

L26. T10 entregado en dos slices porque el rename completo (4545 líneas, 46 paths) excedía el
presupuesto de la review nativa (`lens_context_budget_exceeded`, sin autoridad creada). Decisión del
dueño: partir. `f234f25` introduce el vocabulario Article en `src/` junto al viejo y `16c5147` borra
el viejo, suma los tests del artículo y `test/s15Vocabulary.test.ts`. Las dos reviews cerraron
aprobadas (`review-25ca7551384c7db3`, `review-9a83588c3e6f696f`). `0ec562b` aplica los advisories del
slice B sobre el test de vocabulario. Pendientes del slice A, informativos y no bloqueantes: el guard
llama `.trim()` sin comprobar el tipo (TypeError en vez de `ARTICLE_INVALID` desde JS), la copia de
`values` antes del primer `await` que promete el README no existe, y `docs/issues/002` dice que
`update` no cambia de categoría.

L27. T11 entregado en `45edcbf` (era `003bd78`; el rebase de L29 reescribió los cinco commits de la
slice) con la suite en 209 tests y el verifier independiente en S16-S20 met. La
review nativa (`review-289c5c6cd47aacd8`) encontró un CRITICAL determinístico real: el helper `partValues`
le sumaba "del artículo" al mensaje de valor faltante y cambiaba un mensaje de dominio existente sin que
ningún test lo notara. Corrección de 3 líneas amendada al mismo commit. El validador dirigido que debía
cerrar la corrección no arranca: el provider rechaza su propio binding (`capture-binding-rejected,
missing or stale`) en tres formas distintas, así que la authority queda en `correction_required` sin
quemar y sin aprobar. Decisión del dueño: arreglar docs y tests primero, sin tocar la authority. `bc20078` (era `ae8a3c8`)
corrige el ejemplo del README (pasaba los atributos en orden distinto al de la categoría y explotaba),
ancla el assert del mensaje completo y suma `articleVariantsContract` con los casos que el writer dejó
sin pinchar, entre ellos que `type` no se puede informar. Suite en 218 tests al cerrar esa unidad; 220
al cerrar la review (L29).
Pendientes menores registrados: `ensureSkusAreFree` hace una lectura por sku, `validVariantInputs` no
toma copia antes del `await`, `ArticleData.attributes` y `article.attributes` nombran conceptos distintos,
los comentarios de `ArticleVariant` prometen invariantes que el constructor no verifica, y el test de
`findByVariantSku` usa un solo variante por artículo.

L28. Correcciones del dueño sobre el mapa de huecos del catálogo: `Attribute` no lleva capa de
aplicación, se administra desde las demás capas; los borrados no son del motor sino de la interfaz, que
decide entre borrar o `isActive: false`; y la API de lectura (get por id, filtros, orden, conteos) no le
toca al motor por ahora. Sobre simetría y modelo sí quiere trabajar, y agrega tres conceptos que faltan:
kit de artículos, compatibilidad entre artículos y hooks de comunicación con otros motores. Quedan sin
definir: forma del kit, forma de la compatibilidad, dirección del hook y alcance de `isActive` por
entidad. Es una lista de intenciones para más adelante, no trabajo a encarar ahora: el dueño avisará
cuando quiera retomarla, y recién entonces se definen las formas concretas.

L29. La authority trabada se resolvió y la slice de T11 quedó aprobada. `review-289c5c6cd47aacd8`
estaba en `correction_required` porque el candidato se movió después del freeze (`target_identity`
`1f49d827` contra `authority_target_identity` `904c678e`), no porque el validador estuviera roto: su STATUS
ya no ofrecía ningún slot de validador y pedía `recover`, la salida que el provider dictó con
`disposition=scope_changed`. Con autorización explícita del dueño, `gentle-ai review recover` creó la
sucesora `review-5d2c1f5f7ec1e023` sobre el mismo rango (base tree `b50b66f1`, el árbol de `198bc5f`,
committed-only). Ojo con el selector: ese `base-ref` es un **tree**, e `inspect` rechaza un id abreviado o
no commiteable (`base-ref-unresolvable`); hay que resolverlo a su commit. La review corrió las tres lentes
sobre 2375 líneas y encontró un CRITICAL determinístico: `R3-001`, el mensaje de lista no-array de
`partValues` interpolaba la parte (`los valores del artículo deben ser una lista` en vez de
`los valores deben ser una lista`). El mensaje de valor faltante de L27 era otro; este es el de forma.
RED con dos tests (lado artículo y lado variante), fix de una línea —el mensaje de forma no nombra la
parte— y GREEN con 220 tests. La corrección entró amendada al commit de T11 con `--fixup` y
`rebase --autosquash`, que reescribió los cinco commits de la slice: `003bd78`→`45edcbf`,
`ae8a3c8`→`bc20078`, `50b1015`→`fd48cd9`, `9857e0f`→`2ad72bc`, `8aee9d0`→`6d9f043`. Plan de corrección
de 38 líneas de diff (37 altas más una baja), dentro del budget de 200. El validador dirigido arrancó y
aprobó en 22 s: el `capture-binding-rejected` de L27 era candidato desincronizado, no defecto del
validador. `authority: burned` con `gentle-ai.review-acknowledged/v1`; la entrega queda bajo política
ordinaria.

Advisories de la review aprobada, trabajo futuro separado: `R1-001` el chequeo de sku único es
check-then-act no atómico; `R2-001` `ArticleData.attributes` y `Article.attributes` nombran conceptos
distintos; `R2-002` los comentarios de `ArticleVariant` prometen invariantes que el constructor no
verifica; `R2-003` el guard de forma de variante no rechaza arrays; `R3-002` el camino de variantes
conserva referencias vivas a través del `await`. `docs/issues/002` quedó cerrado: `update` ya acepta
`categoryId` y revalida contra la categoría destino. El frente documental queda cerrado: lo que sigue es
funcionalidad y código.

L30. T12 entregado en `dc5cdc4` (`feat(article)!`, breaking: `SkuAlreadyExistsError` deja de ser
`ApplicationError`). El motor dejó de pre-chequear y la unicidad de sku pasó al adaptador con un índice
`sku → id`. Un worker lo implementó contra S21; el verificador independiente que pidió assess confirmó
los seis bullets por mutación y encontró el agujero real: **el orden** `ensureSkusAreFree` →
`releaseSkus` no estaba pinchado por ningún test, y al invertirlo los 108 tests seguían verdes aunque
un rechazo en `update` soltaba los skus del artículo guardado. Se cerró con tres tests de regresión en
el adaptador (rechazo sin registro a medias, rechazo al re-guardar que conserva los skus propios,
almacén idéntico tras el rechazo) y uno en comandos; la mutación ahora mata el test correcto. Review
nativa `review-b6e29b8d02182b4d` aprobada sin hallazgos, authority quemada. Suite en 231 tests,
`tsc` limpio en fuente y tests. Cambio de contrato registrado en el README: la colisión de id la
chequea el comando, la de sku la rechaza el repositorio dentro de `save`. Queda como advisory
preexistente, fuera de T12: dos `create` concurrentes con el mismo id explícito todavía pueden pisarse
(`ensureIdIsFree` es check-then-act entre awaits).

L31. T13 y T14 entregados. `8d545e4` (`feat(article)!`) cerró la carrera del id: el puerto cambió
`save` por `insert`/`update`, el adaptador chequea y escribe en el mismo tick y `create` perdió
`ensureIdIsFree`. Decisión del dueño (B): `ArticleNotFoundError` y `ArticleAlreadyExistsError`
**quedan en application** y el adaptador los importa, aceptando la dependencia de capas antes que
romper la jerarquía pública otra vez. `0ff0cbd` (`feat(article)!`) hizo idempotente el alta por
contenido: un reintento idéntico devuelve el guardado sin escribir, contenido distinto sigue siendo
`ARTICLE_ALREADY_EXISTS`, y sin id no aplica.

El verificador independiente encontró dos defectos y se corrigieron antes de la review: el
emparejamiento comparaba los ids, skus y nombres informados contra el **conjunto** de todas las
variantes guardadas, así que cruzar los skus entre dos variantes devolvía el guardado (falso
idempotente), y el predicado leía objetos del llamador después de dos `await` (TOCTOU). Quedaron
pinchados por tests, igual que la regla de consumir una guardada por variante informada.

La review nativa (`review-a843512507751368`) reportó un CRITICAL **falso**: `R4-001` afirmaba que
`resolve` chequea unicidad de sku y que por eso un reintento con sku informado revienta antes del
bloque de idempotencia. Tal chequeo no existe desde T12: vive en el adaptador, dentro de `write`, que
el camino idempotente no llama. Se reprodujo por ejecución — un reintento idéntico con sku informado
devuelve el guardado — y el refuter lo había corroborado sin ejecutar. Con autorización del dueño se
ejecutó `review abandon` con `reason: operator_disposition` y la lineage quedó en cuarentena. Su
hallazgo no bloqueante `R3-001` sí era real y se corrigió antes de commitear: la copia previa al primer
`await` ahora cubre los `values` del artículo y de cada variante, preservando `null` para que los
guards sigan rechazando. Suite en 257 tests.

Queda registrado, fuera de este alcance: `update` sigue pasando `values` y `variants` del llamador por
referencia a `resolve` después de sus dos `await`, la misma clase de lectura viva, sin veredicto de
idempotencia en ese camino.

Pendientes del catálogo que el dueño dejó anotados, sin especificar todavía:

- Kit de artículos.
- Compatibilidad entre artículos.
- Hook de comunicación con otros motores.
- `isActive` en lugar de borrado físico, con la interfaz decidiendo.
- Simetría y modelo: la parte que sí quiere tocar más adelante.

Queda fuera por decisión explícita: capa de aplicación de `Attribute` y API de lectura del motor.

L32. Corrección de S13 por una funcionalidad posterior: "ok ahroa el comand y query de compatibility y
anadir cuando se consulta un articulo que devuelva sus compatibilidades sis e pide". La consulta de
artículo puede leer el puerto de compatibilidad, sólo bajo pedido, para devolver los enunciados que
cubren el equipo y su veredicto (`odd/tasks/compatibilidad.md` S24).

L33. Cerrado el pendiente que dejó L31: `update` copia la entrada informada antes de la primera espera
con `copyInformedInput`, igual que el alta, así que mutar `values` o `variants` mientras el caso de uso
espera no cambia lo que se valida ni lo que se guarda. La copia conserva `null`, que sigue fallando con
`ARTICLE_INVALID`. Issue #1. `update` sigue sin veredicto de idempotencia, que es otra decisión.

L34. Corrección del dueño sobre la actualización con variantes, que cambia S20: "el update cuando se
actualiza un producto con variante se debe mover no borrar y crear" y "estricto se manda id de lo que
se va actualizar obligado". La regla vigente hasta acá —"`update` reemplaza el juego completo"— le
regeneraba el id y el sku a cada variante informada sin identidad: borraba y creaba aunque la variante
siguiera existiendo. Ahora la identidad se conserva por `id`, el `id` es obligatorio para actualizar una
variante existente y un `id` ajeno es `VARIANT_NOT_FOUND`. Y sobre la unicidad: "el id es unico y listo
asi es como tinee que ser ssi no es unico es un error de infraestructura" — el motor no la revalida.
