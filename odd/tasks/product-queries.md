# Product queries

Contrato de lectura paginada del catálogo: una página de productos, cada uno con sus variantes
adentro, filtrable por categoría, texto, valores descriptivos y ejes de variante.

## Specs

S1. **Consultas del motor, con plan previo.** Pedido: "vamos hacer los queri como habiamos
quedado primero planeamos que vamos hacer". El plan se cierra antes de escribir código fuente.

S2. **Una sola página, con las variantes adentro.** Corrección del dueño: "a ver no entiendo vien
lo de loa filtros como que devuelve dos resultados. lo que deveria de devolver son las variantes
dentro de sus productos como que dos pagina pages". Contrato:

- `search` devuelve **una** página de productos: `{ items: ProductDescription[], total, offset,
limit }`.
- `ProductDescription` ya incluye `variants`; no se agrega un DTO de variante suelto ni un segundo
  tipo de resultado.
- `total` cuenta **productos**, nunca variantes.

S3. **El filtro viaja al puerto; la paginación es offset + limit + total.** Decisiones del dueño:
"Un método nuevo en el puerto existente" y "offset + limit + total". Contrato:

- `ProductRepository` suma `abstract search(query: ProductQuery): ProductPage` junto a `findById`
  y `findAll`. No hay puerto de lectura separado y el motor **no** filtra sobre `findAll`.
- El puerto devuelve entidades (`Product`), no DTOs: el dominio no depende de la capa de
  aplicación. La proyección queda en `ProductQueries`.
- Filtros: `categoryId`, `text`, `attributes` (valores descriptivos del producto) y `axisValues`
  (valores de los ejes, que viven en la variante).
- AND entre clasificaciones distintas, OR entre opciones de la misma clasificación.
- `text`: contenido sobre el nombre del producto **o** el sku de alguna variante, sin distinguir
  mayúsculas ni acentos. La semántica se documenta en el puerto; cada adaptador la implementa.
- Orden por `name` o `id`, con desempate **final y obligatorio por `id`**.
- `limit` defecto 20, tope 100; `offset` >= 0. Fuera de rango es error, no recorte silencioso.
- Página más allá del total: `items` vacío y `total` intacto; no es error.
- Un `classificationId` que la categoría no declara da cero resultados, no error.
- `total` sale del mismo filtro que `items`.

S4. **`pruneVariants` como opción explícita.** Decisión del dueño: "Las dos, con un flag en la
consulta". Contrato:

- La consulta del puerto no conoce el flag: la poda es proyección, no filtrado.
- `pruneVariants: false` u omitido devuelve todas las variantes del producto; el resultado debe ser
  idéntico al de `describe` para el mismo producto.
- `pruneVariants: true` deja sólo las variantes que cumplen todos los filtros de `axisValues`, con
  sus demás ejes intactos.
- `pruneVariants: true` sin `axisValues` no poda nada.
- Una entrada de la página nunca queda con `variants` vacío: el producto entra sólo si alguna
  variante cumple el filtro de ejes.
- `describe(id)` sigue devolviendo el producto completo.

S5. **Los predicados de filtro viven en el dominio y salen por el barrel.** `ProductFilterRules`
expone las comparaciones puras de consulta (coincidencia de valores, filtro completo, variantes que
cumplen los ejes, texto y comparador de orden) y `domain/product/index.ts` la exporta, para que el
adaptador en memoria y la poda usen el mismo código y cualquier adaptador externo reimplemente la
misma semántica sin adivinarla. `ProductRules` queda para los invariantes de ejes.

## Tasks

| ID  | Specs      | Ruta   | Commit                                                                                                                                                                   |
| --- | ---------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T1  | S3, S5     | inline | C1: tipos de consulta, predicados y comparador en `ProductFilterRules`, `search` abstracto y su implementación en el repositorio en memoria, con tests                   |
| T2  | S3         | inline | C2: validación de la consulta en la capa de aplicación (`productQueryRules`, `productQueryGuard`, errores con código estable) con tests RED primero                      |
| T3  | S2, S3, S4 | inline | C3: `ProductQueries.search` con DTO de página, resolver de clasificaciones memoizado por página y poda de variantes, con tests incluido el diferencial contra `describe` |
| T4  | S1         | inline | C4: listado real en `src/app.ts` y `README.md` corregido con el contrato de lectura documentado                                                                          |

## Log

L1. "vamos hacer los queri como habiamos quedado primero planeamosnque vamos hacer"

L2. "a ver no entiendo vien lo de loa filtros como que devuelve dos resultados. lo que deveria de
devolver son las variantes dentro de sus productos como que dos pagina pages. qu3 vas hacer
exactmawnte"

L3. Decisiones del dueño, en orden: filtro con "Un método nuevo en el puerto existente";
paginación "offset + limit + total"; atributos con "Dos filtros: attributes y axisValues"; variantes
con "Las dos, con un flag en la consulta".

L4. Hallazgos de la exploración que condicionan el plan: los puertos sólo tienen `findById` y
`findAll`; no existe `createdAt` en `Product` (`src/core/domain/product/product.ts:10-16`), así que
no hay orden por fecha; `projectProduct` ya recibe el resolver de clasificaciones como parámetro,
así que la proyección por página se memoiza sin tocar `describe`; `README.md` afirma "Skeleton only"
y está desactualizado.

L5. Verificación independiente (`gentle-ai-verify`, read-only, sin tocar el workspace): APROBADO tras
una corrección. Hallazgos y cierre: (1) bloqueante S5 — `ProductFilterRules` no salía por el barrel,
así que un adaptador externo no podía reutilizar la semántica; se exporta desde
`src/core/domain/product/index.ts:16` y S5 se corrigió para nombrar la clase real; (2) la invariante
"nunca `variants` vacío" no se revalida en la proyección: se documentó como precondición del puerto;
(3) un test de sku pasaba aunque se borrara la búsqueda por sku (`"funda"` estaba en el nombre
`"Funda"`): ahora busca `"iph14"` y falla por mutación si se quita la rama; (4) `filter: null` desde JS
da `TypeError`: aceptado como riesgo asumido, la superficie es TypeScript estricta; (5) el adaptador
no aplica rango ni tope: documentado como precondición (la consulta llega validada); (6) `text` en
blanco no restringe: documentado en el puerto. Checks del verificador: `pnpm typecheck` 0, 281 tests,
prettier limpio, `pnpm demo` 0.

L6. Review nativo `review-71ffca64282a69be` (tier medium, lente reliability, luego refuter): el
reviewer marcó `R3-001` **CRITICAL** diciendo que `src/index.ts` no exportaba `ProductFilterRules` y
que el test de superficie fallaba. Es falso y quedó desmentido por ejecución: el test pasa (20/20) y
la cadena `src/index.ts:2 → core/index.ts:2 → domain/index.ts:3 → product/index.ts:16` ya existía;
`git status` no muestra esos tres archivos porque no hubo que tocarlos. Causa del error: el reviewer
dedujo la superficie pública desde la línea vieja del README ("public surface intentionally empty")
—la que este mismo cambio corrige— en vez de leer el barrel. Con decisión explícita del dueño el
linaje se abandonó (`review abandon`, `reason: operator_disposition`, registro
`gentle-ai.review-reclaim-record/v1` committed, hallazgos descartados: `00-review-reliability`).

L7. Sin commits: el acuerdo de trabajo del dueño prohíbe commitear sin orden explícita. El árbol
queda con 12 archivos modificados y 7 nuevos, verde, listo para partirse en las cuatro unidades.
