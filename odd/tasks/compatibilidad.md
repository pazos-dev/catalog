# Compatibilidad entre artículos

Motor de catálogo, rama `rewrite/engine-v2`. Agregado propio que enuncia qué equipos sirve un
artículo, con polaridad y objetivo compuesto por pares (atributo, valor). Issue #6.

## Specs

S1. **La compatibilidad es un agregado aparte.** Decisión del dueño: "En el motor, agregado propio".
`Compatibility` tiene su puerto, su capa de aplicación y su adaptador en memoria; no es un campo del
`Article` ni cambia su construcción ni su firma.

S2. **El objetivo es un par (atributo, valor), no una entidad.** Decisión del dueño: "Par (atributo,
valor), como propongo". El motor no tiene registro de valores —`Attribute` es `id`, `name` y
`createsVariant`— y los valores viven como texto libre dentro de artículos y variantes, así que el
objetivo no puede apuntar a una entidad que no existe.

S3. **El objetivo es una conjunción de pares.** Pedido del dueño: "digamos que decimos compatible con
modelo A02 pero existe modelo A02 de xiaomi y samsung y de lo que s compatible es de samsung entonces
hay habira que especificar dos atributos para colocar la marca y el modelo". `target` es una lista de
`{ attributeId, value }` y coincide sólo cuando **todos** los pares coinciden:
`[{Marca,Samsung},{Modelo,A02}]` no coincide con el A02 de Xiaomi.

S4. **Polaridad y objetivo vacío.** Pedido del dueño: "puede ser esto es compatible con todo lo que
tenga este atributo o a la inversa no es compatible con todo de este atributo o tener dirigidos
compatible con estte este y este". `effect` es `"include"` o `"exclude"`. Un `target` vacío significa
**todos** y es la forma de decir "sirve para casi todos" con unos pocos enunciados. Decisión del
dueño: "Sí: vacío significa todos".

S5. **Varios enunciados por artículo.** Pedido del dueño: "y tambie se puende tener mas de una
compatibilidad". Cada enunciado se declara y se quita por separado; no hay un juego que se reemplace.

S6. **Validez del enunciado.** Al construir: `id`, `articleId` y cada `attributeId` con id válido;
`effect` es uno de los dos; ningún `value` queda vacío después del plegado (`COMPATIBILITY_INVALID`).
Un `target` no repite `attributeId`, porque un artículo lleva un solo valor por atributo
(`COMPATIBILITY_INVALID`). Camino de alta: el artículo tiene que existir (`ARTICLE_NOT_FOUND`) y cada
atributo también (`ATTRIBUTE_NOT_FOUND`). Decisión del dueño sobre el valor: "Solo validar el
atributo" — el valor no se exige contra ningún artículo, el atributo sí.

S7. **El mismo enunciado no se declara dos veces.** Mismo `articleId`, mismo `effect` y mismo conjunto
de `target` plegado es un duplicado: `COMPATIBILITY_ALREADY_EXISTS`. Lo garantiza el adaptador en el
mismo tick de la escritura, como la unicidad de sku (S21) y la colisión de id (S22); el motor no
pre-chequea.

S8. **El motor resuelve el veredicto.** Decisión del dueño: "El motor resuelve el veredicto". Dado un
equipo —una lista de pares (atributo, valor)— un enunciado coincide cuando todos sus pares coinciden,
comparando el valor plegado; el `target` vacío coincide siempre. Gana el enunciado que coincide con
**más pares** (la especificidad es la cantidad de pares del `target`); a igual cantidad gana
`exclude`. Decisión del dueño: "Gana el más específico", con el empate resuelto por el `exclude`.

S9. **Consulta paginada con veredicto.** `CompatibilityQueries.search({ values, page })` devuelve
`{ items, total, offset, limit }` con `items[] = { article, verdict }`, `verdict` `"included"` o
`"excluded"`, `limit` por defecto 20 y válido entre 1 y 100, `offset` >= 0, fuera de rango
`PAGE_INVALID`. Sólo aparecen los artículos que declararon algún enunciado: el que no declaró nada no
está ni incluido ni excluido, simplemente no se pronuncia. Al puerto viaja el equipo, no la ventana:
el veredicto es política del dominio y la página no se puede cortar antes de resolverlo, así que se
corta en la aplicación y el orden es por id de artículo —el único estable que no lee un candidato por
página—.

S10. **Alta, baja y lectura de los enunciados de un artículo.** `CompatibilityCommands.declare`,
`CompatibilityCommands.remove` (`COMPATIBILITY_NOT_FOUND` si no está) y
`CompatibilityQueries.ofArticle(articleId)`, que devuelve los enunciados declarados sin resolver
veredicto.

S11. **Baja de los enunciados de un artículo.** Los enunciados son del artículo, pero el motor no
tiene unidad de trabajo entre agregados: la baja del artículo no los borra sola. El camino es
explícito —`CompatibilityCommands.removeForArticle(articleId)` antes de borrar el artículo— y la
consulta de compatibilidad ignora los enunciados cuyo artículo ya no existe, para que un corte entre
las dos escrituras no invente compatibilidades.

S24. **La consulta de artículo devuelve las compatibilidades si se piden.** Pedido del dueño: "y
anadir cuando se consulta un articulo que devuelva sus compatibilidades sis e pide". Decisiones del
dueño: "Flag opcional en ArticleQueries.search" y "Enunciados con veredicto".

- `ArticleQueries` recibe también el puerto de compatibilidad. Con el pedido, el ítem de la ventana
  trae los enunciados del artículo que **cubren el equipo pedido** y el veredicto que el motor resuelve
  con la regla de S8. Sin el pedido, el ítem no trae compatibilidades.
- El pedido lleva el equipo: `compatibilities: { values }`. Sin equipo no hay veredicto, y el motor no
  inventa uno.
- Sólo vuelven los enunciados que coinciden con ese equipo, no todos los del artículo: los demás no
  dicen nada sobre el aparato que el llamador está mirando.
- Un artículo que no declara nada sobre ese equipo no trae el campo: no pronunciarse no es lo mismo
  que declararse incompatible.
- El costo es una sola lectura por página (`findMatching` del puerto de compatibilidad), no una lectura
  por artículo.
- El ítem pasa a ser `{ article, compatibilities? }`, así que cambia la forma actual de `items`: es un
  cambio de contrato del paquete y se anota como tal en el README.

## Tasks

| ID  | Specs          | Qué entrega                                                                                                                  | Commit    |
| --- | -------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------- |
| T1  | S1-S7, S10-S11 | Agregado `Compatibility`, errores, guards, puerto, comandos de alta y baja, adaptador en memoria con índice y baja explícita | `0676ec9` |
| T2  | S8-S9          | Regla de veredicto en el dominio, consulta paginada con veredicto y README                                                   | `3e4eaa2` |
| T3  | S24            | La consulta de artículo devuelve los enunciados que cubren el equipo pedido, con su veredicto                                | pendiente |

## Log

L1. Pedido del dueño: "no anota todo eso en issues y vamos hacer las compatibilidades. empezamos
aplanear como ahcerlo". Se leyeron como autorizadas las dos cosas: cargar los pendientes como issues
(hecho: repo `pazos-dev/catalog` privado, issues #1 a #8) y planear la compatibilidad. No se toca el
pendiente de `update` (issue #1).

L2. Decisiones del dueño sobre la forma, textuales: "En el motor, agregado propio"; "Par (atributo,
valor), como propongo"; "Solo validar el atributo"; "Gana el más específico"; "Sí: vacío significa
todos"; "El motor resuelve el veredicto".

L3. Corrección del dueño que cambió el diseño: "digamos que decimos compatible con modelo A02 pero
existe modelo A02 de xiaomi y samsung y de lo que s compatible es de samsung entonces hay habira que
especificar dos atributos para colocar la marca y el modelo. y tambie se puende tener mas de una
compatibilidad". Un par suelto no alcanza: el objetivo pasó a ser una conjunción (S3) y la polaridad
(S4) dejó de ser opcional, porque "no compatible con todo de este atributo" exige `exclude`.

L4. Propuestas del agente que el dueño todavía no confirmó, anotadas para no darlas por decididas: la
cascada de S11, que el artículo sin enunciados no aparezca en la consulta (S9) y que un `target` vacío
sea la única forma de decir "todos" —no hay comodín por atributo con valor cualquiera—.

L5. T1 y T2 implementadas y commiteadas en `0676ec9` y `3e4eaa2`, con la autorización del dueño ("esta bien hazlo solo manen la
estructura y la arquitectura que quede optimo y respeta la forma de escribir el codigo"). Dos specs cambiaron respecto de lo
escrito, por la arquitectura que el dueño pidió respetar: S11 dejó de ser una cascada automática —el
motor no tiene unidad de trabajo y acoplar `ArticleCommands` al puerto de compatibilidad habría
metido un agregado dentro de otro— y pasó a una baja explícita más una lectura defensiva; S9 dejó de
mandar la ventana al puerto, porque el veredicto es regla del dominio y la página no se puede cortar
antes de resolverlo, así que se corta en la aplicación y el orden es por id.

L6. Los tres tests propios tenían defectos que el worker no podía corregir y corrigió el padre, sin
tocar las specs: un fixture insertaba dos veces el mismo hecho (`art-1` + `include` + objetivo vacío)
y chocaba con la regla de duplicado (S7); una aserción esperaba que el enunciado de objetivo vacío de
`art-2` no coincidiera con un equipo, cuando «vacío significa todos» (S4); y un test intentaba mutar
un campo `readonly` sin castear, lo que rompía `tsc`. Evidencia de la entrega: 319 tests en 20
archivos, `npm run typecheck` limpio en fuente y tests, y `prettier --check .` limpio.

L7. Pedido del dueño sobre el agregado ya entregado: "ok ahroa el comand y query de compatibility y
anadir cuando se consulta un articulo que devuelva sus compatibilidades sis e pide". Decisiones del
dueño: el pedido entra por un flag de `ArticleQueries.search` y cada artículo devuelve los enunciados
que cubren el equipo más el veredicto. Consecuencia de arquitectura, anotada para no esconderla: la
lectura de artículo pasa a leer el puerto de compatibilidad —es la única forma de una sola respuesta
con todo— y el ítem de la página cambia de forma a `{ article, compatibilities? }`.
