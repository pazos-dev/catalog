# Actualización optimista del artículo

Motor de catálogo, rama `rewrite/engine-v2`. El almacén guarda una revisión por artículo y `update`
la exige, para que dos escritores no se pisen. Issue #9.

## Specs

S1. **Dos escritores no se pisan.** El `update` no pierde nada por sí mismo: relee, aplica, valida y
escribe, o no escribe nada. La pérdida viene del llamador, que manda campos de lista derivados de una
lectura vieja: `values` y `variants` se reemplazan completos, así que lo que el otro escritor agregó
se borra sin error. Motivación del dueño: "lo que propones es por si mas de una persona usa el sistema
esta bien". Decisión del dueño: la revisión es **obligatoria**.

S2. **El almacén guarda una revisión por artículo.** `insert` guarda revisión 1; cada `update` guarda
`revision + 1`. La revisión es del artículo entero: una variante agregada, quitada, renombrada o con
otro sku sube la revisión igual que un cambio de nombre. No hay revisión por campo ni por variante.

S3. **El que va a escribir lee el estado.** `ArticleRepository.stateOf(id): Promise<ArticleState |
null>` con `ArticleState { article; revision }`. `findById` queda igual para los que sólo leen, y la
consulta de artículo no cambia: el listado no necesita revisión, la necesita el que abre el formulario
de edición.

S4. **`update` exige la revisión esperada.** `ArticleRepository.update(article, expectedRevision)` y
`ArticleCommands.update(id, input, { expectedRevision })`. Obligatoria: no hay camino que escriba sin
chequear, porque una garantía opcional es una que alguien va a olvidar. Si no coincide, `ARTICLE_STALE`
—error de aplicación, como `ARTICLE_ALREADY_EXISTS`, importado por el adaptador— y no se escribe nada.

S5. **Un reintento de la misma actualización no es un conflicto.** Con la revisión vencida se relee el
estado y se reconstruye el candidato desde lo guardado: si `representsSameRequest` —el predicado del
alta (S23 de `reescritura-del-motor.md`)— lo reconoce, se devuelve lo guardado y no se escribe. Sin
esto, un reintento después de un corte fallaría con `ARTICLE_STALE`, que es mentira. La comparación es
por valores resueltos y nunca por la identidad que el motor genera: una variante informada sin id ni
sku recibe unos nuevos en cada llamada, así que comparar identidad convertiría todo reintento en
conflicto.

S6. **Precedencia de los rechazos: primero la revisión, después el sku.** Una escritura con revisión
vencida y un sku que ya es de otro artículo se rechaza con `ARTICLE_STALE`, no con
`SKU_ALREADY_EXISTS`: el sku puede estar tomado justamente por el cambio que hizo el otro escritor, y
juzgar el contenido de una foto vieja confunde. Con la revisión al día, el sku se juzga como hoy.

S7. **Mover una variante de un artículo a otro no es atómico.** No hay operación de traspaso: son dos
`update` —quitarla de un artículo, agregarla al otro— y en el medio el sku queda libre, así que otro
escritor puede tomarlo. El motor no tiene unidad de trabajo entre escrituras y la revisión no lo
arregla. Se documenta como limitación; si el traspaso hace falta, va como operación explícita y con la
misma advertencia.

S8. **La revisión no reemplaza lo que ya existe.** El alta sigue como está: `insert` rechaza el id
tomado y el sku ajeno lo rechaza el adaptador. La revisión cubre la escritura sobre un artículo que ya
existe, que es otro problema.

S9. **El id de la variante es único por construcción, y no es una regla del motor.** Decisión del dueño:
"el id es unico y listo asi es como tinee que ser ssi no es unico es un error de infraestructura". El
motor genera los ids y los usa tal cual cuando el llamador los informa; no los valida ni emite un
error de dominio o de aplicación por un duplicado, porque un duplicado no es un error del catálogo:
es una falla del almacén. La garantía es de la infraestructura —la clave del almacén—, no del caso de
uso. El adaptador persistente la da con su clave primaria; el adaptador en memoria tiene que
reproducirla fallando con un error técnico, no con un error del catálogo.

## Tasks

| ID  | Specs     | Qué entrega                                                                                                          | Commit    |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------- | --------- |
| T1  | S2-S4, S6 | Revisión en el puerto y el adaptador en memoria, `stateOf`, `update` con revisión esperada y precedencia de rechazos | `3ba53e8` |
| T2  | S5        | Reintento reconocido por contenido, reusando el predicado del alta                                                   | `3ba53e8` |
| T3  | S3, S7    | README con el flujo de edición y la limitación del traspaso de variante                                              | `3ba53e8` |

## Log

L1. Pedido del dueño: "planeamos el update primero", sobre el hueco de dos actualizaciones simultáneas
del mismo artículo. Su modelo del `update`: "el update se dice de quien es y se le pasa los cambios. el
update lee y actualiza si todo sale bien guarda y devuelve si no no guarda nada". El agente confirmó que
ese modelo es correcto: el `update` no pierde nada por sí mismo.

L2. Decisión del dueño: "y entendi lo que propones es por si mas d euna persona usa el sistema esta
bien". La revisión es obligatoria y el diseño queda cerrado en cinco puntos: el almacén la guarda, el
que escribe lee el estado, `update` la exige, el reintento se reconoce y la lectura la expone.

L3. Corrección del dueño que agregó reglas: "falta otra regla que pasa si cambia los articulos de la
variantes". De ahí salieron S5 (el reintento se reconoce por contenido, porque las variantes sin id
reciben identidad nueva en cada llamada), S6 (la revisión gana sobre el sku en el rechazo) y S7 (el
traspaso de una variante no es atómico por falta de unidad de trabajo).

L4. Corrección del agente al escribir el documento: la revisión **no** entra en la consulta de
artículo, aunque la propuesta original lo decía. El que edita lee con `stateOf`; el listado no necesita
revisión, así que el ítem de S24 y la consulta quedan intactos.

L5. Pendiente de decisión del dueño: si T1 a T3 se implementan ahora sobre el adaptador en memoria o
junto con el adaptador persistente (issue #2), donde la revisión es una columna de verdad.

L6. El agente levantó que el id de la variante que manda el llamador no se verifica y que el adaptador
en memoria aceptaría el mismo id en dos artículos, mientras una base real lo rechazaría por clave
primaria. El dueño cerró la discusión: "el id es unico y listo asi es como tinee que ser ssi no es
unico es un error de infraestructura". Queda como S9: el motor no lo valida, la garantía es del
almacén y un duplicado se trata como falla técnica.

L7. Decisión del dueño: "ok dale con la revision" → T1-T3 se implementan ahora sobre el adaptador en
memoria; el adaptador persistente (issue #2) heredará la revisión como columna. Refinamiento del
agente al implementar S5: la comparación del reintento no puede ser campo a campo contra lo informado
—el `update` es parcial y lo omitido conserva—, así que se reconoce reconstruyendo el candidato desde
el estado nuevo y comparándolo con ese estado: si son iguales, la actualización ya está aplicada y se
devuelve sin escribir; si no, es conflicto real.
