# Contrato de borrado del puerto

**Estado:** decidido · **Implementado:** sí · **Decisión:** del dueño

**Reescrito contra el motor v2.** La versión anterior nombraba guardas de "en uso"
del motor (`CATEGORY_IN_USE`, `CLASSIFICATION_IN_USE`, `SKU_IN_USE`) y un
`removeIfUnchanged` que comparaba la identidad de la instancia. Ninguna de las dos
cosas existe en `src/`; donde el contrato cambió, este documento lo dice.

## La decisión

**No hay soft delete.** No existe `isActive` en ninguna entidad y el motor no
distingue entre borrar y desactivar: `remove` borra. Lo activo y lo inactivo es
lógica de la interfaz, no del motor.

## El contrato del puerto

Vale para los cuatro puertos —atributo, categoría, artículo y compatibilidad—:

- **Las lecturas devuelven sólo entidades vivas.** `findById`, `findAll`,
  `stateOf`, `findByVariantSku`, `findByArticleId`, `findMatching` y las tres
  `search` no exponen lo borrado: la aplicación nunca ve un inactivo, así que el
  motor no tiene un solo `if` de estado.
- **`remove` saca la entidad de esa vista.** Cómo lo haga el adaptador es asunto
  suyo.
- **Para el llamador, borrado y desactivado son lo mismo.** Después de `remove`,
  `findById` devuelve `null`, sea cual sea la implementación.

## Qué queda del lado del motor

**Nada de "en uso", y esto corrige el contrato anterior:**

- No existen `CATEGORY_IN_USE`, `CLASSIFICATION_IN_USE` ni `SKU_IN_USE`, y la
  tabla de errores del README no tiene ningún código de "en uso" porque no hay
  guarda de uso en el dominio ni en la aplicación. `CategoryCommands.remove`,
  `ArticleCommands.remove` y `CompatibilityCommands.removeForArticle` comprueban
  sólo que la entidad exista y delegan la baja en el adaptador.
- **La regla vive en el esquema, no en el motor.** `articles.category_id` y
  `category_attributes.attribute_id` referencian sin cascada; el adaptador de
  PostgreSQL traduce el `23503` a `PostgresConstraintError`
  (`POSTGRES_CONSTRAINT`) con un mensaje que nombra la categoría o el atributo
  (`src/postgres/postgresCategoryRepository.ts`,
  `src/postgres/postgresAttributeRepository.ts`, spec S13).
- **Es una desviación deliberada de paridad:** el adaptador en memoria acepta las
  dos bajas. Un test en memoria no puede reproducir ese rechazo.
- **El sku no queda preso.** `insert` y `update` lo juzgan contra el índice del
  catálogo y `remove` lo libera, así que el código de un artículo borrado vuelve a
  estar libre.

## Consecuencias aceptadas

- **No hay reactivación por API.** Si el motor nunca ve inactivos, no puede pedir
  "reviví este". Recuperar algo borrado es operación de base o de administración.
  Si algún día se quiere desde el motor, el puerto necesita un `restore` y el motor
  tiene que conocer los dos estados.
- **El sku de un artículo borrado queda libre.** Es lo deseable —reusar el código
  de algo cancelado— pero si el adaptador guarda la fila con índice único sobre
  sku, reactivar choca. Problema del adaptador.
- **La baja no mira la revisión.** `remove(id)` recibe sólo el id: no hay
  `expectedRevision` ni comparación de identidad, así que una baja no detecta que
  otro cambió el artículo mientras tanto —pisa el cambio en vez de avisar—. Una
  edición que llega después de la baja falla con `ARTICLE_NOT_FOUND`, y una edición
  simultánea pasa o pierde en el compare-and-swap, nunca deja el artículo a medio
  escribir.
