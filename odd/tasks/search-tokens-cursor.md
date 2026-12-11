
## Entrega

El trabajo se entrega en `contability-platform` (el monorepo), no en este repo, porque
`engines/catalog` es idéntico al `main` de acá y el port es copia directa de los
archivos versionados (el lockfile y `dist/` quedan afuera).

Cadena apilada sobre `main`, un PR por cosa, todos draft:

| parte | rama | commit | contenido | tests |
| --- | --- | --- | --- | --- |
| 1 | `feat/search-tokens` | `c11a0b5` | tokens y orden por coincidencias | 519 |
| 2 | `feat/search-cursor` | `bbf6c30` | cursor keyset | 541 |
| 3 | `feat/search-counts` | `190a5f5` | conteos opt-in, caché TTL, índice trigram | 567 |
| 4 | `docs/search` | pendiente | README y contrato documentado | — |

Tamaños: 676, 925 y 880 líneas agregadas. Cada una pasa el slice de ~400 porque los
tests viajan con la unidad que verifican; el corte por concern es el que da rebanadas
revisables, no el conteo de líneas.

Incidente de entrega (L19): los merges del motor de contabilidad (`acbc9a7`, `6167854`)
se commitearon sobre `feat/search-counts` mientras esa rama era el checkout, así que
el PR 3 apareció con 35 archivos ajenos. Por decisión del humano se espera a que su
merge termine; después se recrea `feat/search-counts` en `190a5f5` y el PR queda con
su rebanada sola.
