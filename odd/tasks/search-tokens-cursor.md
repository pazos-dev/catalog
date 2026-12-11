# search: tokens, cursor y conteos opcionales

Búsqueda flexible por tokens sobre el nombre del artículo, paginación por cursor
(keyset) y conteos fuera del camino por defecto, con caché de TTL inyectable.
Todo medido antes de escribir código: los números de referencia están en `## Evidencia`.

## Specs

- S1. **Tokens.** El texto de búsqueda se pliega con `foldText`, se parte por
  espacios, se descartan los vacíos, se deduplica y se conserva el orden. Máximo 8
  tokens; el resto se ignora. Un texto vacío o en blanco es "sin texto", no un
  token vacío.
- S2. **Semántica OR.** Un artículo entra si **algún** token aparece como substring
  de `name_folded` (`name_folded LIKE '%' || token || '%'`). Con un solo token el
  comportamiento es el de hoy: substring del nombre, sin anclaje.
- S3. **Orden por coincidencias.** `match_score` es la cantidad de tokens que
  aparecen en el nombre. El orden es `match_score DESC, name_folded COLLATE "C",
  id COLLATE "C"`. Sin tokens, el orden es `name_folded COLLATE "C", id COLLATE "C"`.
  **Enmendada (L11):** el orden por score aplica sólo con **dos o más tokens**. Con
  uno solo el score es constante —todas las filas que pasan el filtro valen 1—, así
  que ordenar por él no cambia el resultado y sí cambia el plan (489 ms medidos
  contra los 302 ms del recorrido por nombre). Con un solo token el cursor no lleva
  `matchScore`, y el cursor de una búsqueda de un token no continúa una de dos.
- S4. **Cursor (keyset).** La paginación por cursor es un string opaco que emite el
  motor; el llamador nunca lo construye. Sin tokens el cursor lleva
  `(nameFolded, id)`; con tokens lleva `(matchScore, nameFolded, id)`. Comparación
  keyset: `(a, b) > ($1 collate "C", $2 collate "C")`; **el `collate "C"` es
  obligatorio** en la comparación, sin él el planner no usa el índice como rango
  (medido: 93 ms contra 3,6 ms).
- S5. **`hasMore` y `nextCursor`.** Se lee `limit + 1` filas: si aparece una extra
  hay página siguiente y `nextCursor` es la posición de la última fila entregada.
  `nextCursor` es `null` en la última página.
- S6. **`offset` sigue existiendo.** Se conserva `page.offset` para los llamadores
  actuales y se documenta su costo (O(offset) sobre el índice). El cursor es el
  camino para profundizar; ninguno de los dos rompe el contrato vigente.
- S7. **Conteos optativos, por omisión ausentes.** `counts: "none" | "exact"`,
  **default `"none"` (L12)**: las claves `total` y `catalogTotal` sólo viajan cuando
  el llamador las pide, y así la página no paga la pasada completa sobre la
  relación (66–180 ms medidos). Con `"exact"` se cuenta y se cachea.
- S8. **Caché de conteos con TTL, por defecto encendida (L12).** Puerto
  `ArticleSearchCountCache` (`read(key)`, `write(key, value, ttlSeconds)`) que
  recibe `ArticleQueries`. Cuando el llamador no inyecta nada, el motor arma una
  implementación in-memory con `DEFAULT_COUNT_TTL_SECONDS = 30`; pasar `null` la
  apaga y pasar `{ cache, ttlSeconds }` manda. La clave es la lista de tokens
  ordenada alfabéticamente (el score no depende del orden). **No hay invalidación
  por escritura**: el TTL es la única cota de frescura, así que un alta no refresca
  el número hasta que vence. La implementación vive en la capa de aplicación porque
  es el default del motor: la aplicación no puede depender de un adaptador.
- S9. **Índice trigram.** `create extension if not exists pg_trgm` al crear el
  esquema, más un índice GIN `articles_name_folded_trgm` sobre
  `(name_folded gin_trgm_ops)`. El opclass se resuelve desde el esquema real de la
  extensión (`pg_extension.extnamespace`): sin cualificarlo, un catálogo cuyo
  `search_path` no incluye ese esquema falla con `42704` (medido en esta máquina,
  donde `pg_trgm` vive en `catalog_perf_c`). El índice es sólo velocidad: sin él
  las consultas siguen siendo correctas.
- S10. **Paridad in-memory.** El adaptador in-memory implementa la misma
  semántica (tokens, score, cursor, `hasMore`, `nextCursor`, conteos optativos) y
  la suite de paridad lo verifica contra PostgreSQL.
- S11. **Errores.** Cursor no decodificable o que no corresponde al tipo de
  consulta: `InvalidCursorError`. `limit` fuera de [1, 100] u `offset` negativo:
  `InvalidPageError`, como hoy.
- S12. **Documentación.** `README.md` describe tokens, orden, cursor, `counts` y la
  caché de TTL; el ejemplo de uso y la sección de persistencia se actualizan. Nada
  del contrato actual queda sin documentar.

## Evidencia (medida en el catálogo de prueba, 1.006.124 artículos)

| diseño | página | conteo |
| --- | --- | --- |
| hoy: `strpos` 1 token | 169–291 ms | 156–180 ms |
| AND 2 tokens con GIN trigram | 7,2 ms | — |
| OR 2 tokens, `order by` nombre | 4,7 ms | 326 ms |
| OR 2 tokens, orden por coincidencias (S3) | **326 ms** | 326 ms |
| OR con `ts_rank` full-text | 1.036 ms | 367 ms |
| cursor keyset `collate "C"` | **3,5 ms constante** | — |
| `offset` 240k / 900k | 103 ms / 304 ms | — |

Costo aceptado en S3: con un token ancho (1 de cada 10 artículos) ordenar por
coincidencias toca todas las coincidencias. Es una decisión del llamador, no un
defecto a corregir en silencio.

## Tasks

- T1 · S1-S3 · contrato de tokens y orden en el filtro del dominio (`ArticleFilter`) · commit 1
- T2 · S4-S6 · cursor keyset: tipo, código opaco, `hasMore`, `nextCursor` · commit 1
- T3 · S7-S8 · conteos optativos y puerto de caché con TTL · commit 2
- T4 · S9 · extensión, índice GIN y regeneración de `sql.generated.ts` · commit 2
- T5 · S10 · adaptador in-memory con la misma semántica · commit 3
- T6 · S11-S12 · errores y documentación · commit 3
- T7 · todos · tests: núcleo, in-memory, integración PostgreSQL y paridad · commit 3

## Log

- L1 (usuario, literal): "y si implementas cursores para cuando hay muchos datos. el count si lo pasamos a cacheable. y tambien hay que poder hacer busquedas mas flexibles solo colocar dis a15 y que filtre o dis a 15 y traer todas las coincidencias eso creo que se hacia con like."
- L2 (decisión del usuario): semántica OR, ordenada por cantidad de coincidencias.
- L3 (decisión del usuario): "el llamador decide. y anadimos ttl cacheable".
- L4 (decisión del usuario): `pg_trgm` + índice GIN.
- L5 (decisión del usuario): las tres cosas ahora, en unidades separadas.
- L6 (decisión del padre): default `counts: "exact"` y `offset` conservado, para no romper a los consumidores actuales (el paquete lo consume la app de inventario). El camino rápido es opt-in y queda documentado.
- L7 (evidencia): el keyset sin `collate "C"` en la comparación cae a 93–100 ms porque el planner no lo usa como rango; el índice es `(name_folded COLLATE "C", id COLLATE "C")`.
- L12 (decisión del usuario, reemplaza L6): "deja el conteonpara elnwue lo pida y cachealo". El default de `counts` pasa a `"none"` y la caché de conteos pasa a estar encendida por defecto con TTL de 30 s (`null` la apaga). Consecuencia aceptada: un llamador que hoy lee `result.total` sin pedirlo deja de recibirlo y tiene que pasar `counts: "exact"`; es un cambio de comportamiento del contrato, no de tipos.
- L11 (evidencia, enmienda de S3): la primera corrida con el motor nuevo midió peor que el viejo en dos caminos. Uno era ruido —la máquina pasó de loadavg 4,8 a 33,5 durante la corrida— y el otro era real: con **un solo token** el `order by match_score desc` es constante y el planificador abandona el recorrido ordenado del índice por un `Gather Merge` + sort de 91k filas (489 ms contra 302 ms). La regla del score pasó a `ordersByMatchScore(tokens) = tokens.length > 1`, compartida por aplicación y adaptadores, y el cursor de un token dejó de llevar score.
- L8 (evidencia): el ranking por coincidencias es el costo real (326 ms con GIN, 1.036 ms con full-text) y no hay índice que lo evite; se acepta por decisión del llamador.
- L9 (verificación del padre): suite completa 551/551 en 42 archivos, `pnpm typecheck` y `pnpm build` en 0. Revisado a mano: `likePatternOf` escapa `\`, `%` y `_`; la numeración de parámetros del keyset (`scoreAt/nameAt/idAt/limitAt/offsetAt`) es correcta con y sin tokens; el `collate "C"` viaja en los dos parámetros de la comparación; el opclass del GIN se resuelve desde `pg_extension.extnamespace` y el bloque falla ruidoso si falta la extensión; el cursor se rechaza en la aplicación antes de tocar el puerto.
- L10 (entrega): las tres unidades quedaron en **un solo commit** (`fa635a9`, 2.185 líneas). No se partieron porque `src/core/application/article/articleQueries.ts` y `src/postgres/articles/queries.ts` concentran las tres concerns (tokens, cursor y conteos): cualquier corte por hunks dejaría un commit que no compila. Partirlas de verdad exige separar antes esos dos archivos, y eso es una decisión aparte. `README.md` quedó sin commitear porque ya traía 134 líneas sin commitear del humano: mezclarlas habría sido peor.
