# Notificar a los consumidores cuando el catálogo cambia

**Estado:** pendiente · **Implementado:** no · **Decisión:** del dueño

**Revisado contra el motor v2.** La versión anterior decía que `updatedAt` “ya
existe” y que el motor escribía en “los tres puertos”. Ninguna de las dos cosas es
cierta hoy: el campo no existe y los puertos son cuatro.

## Contexto

El motor es puro: escribe en los cuatro puertos —atributo, categoría, artículo y
compatibilidad— y no sabe quién más está mirando. Hoy, cuando una variante nace con
su sku, aparece un artículo o se borra una categoría, **el consumidor se entera
sólo si vuelve a preguntar**.

El caso concreto es inventario. Cuelga el stock del sku, así que necesita saber dos cosas: qué skus
nuevos existen y qué skus desaparecieron. Sin aviso, la única salida es un barrido paginado del
catálogo entero —de a 100 artículos por página, el máximo que admite `search`—.

## Las opciones

**A. Puerto de notificación.** Un cuarto puerto que recibe hechos del motor:
`onArticleCreated`, `onVariantAdded`, `onVariantRemoved`, `onArticleRemoved`. El motor avisa dentro
de la misma operación; el adaptador decide si eso es un evento, una cola o una tabla de salida.

Costo: el fallo del consumidor pasa a fallar la escritura, o hay que decidir que se avisa sin
esperar confirmación. Y un aviso dentro de una transacción puede perderse si la transacción revierte.

**B. Tabla de salida en el adaptador.** El motor no cambia: el adaptador que escribe el artículo
escribe también el hecho en una tabla de salida, y el consumidor la lee. Es la solución habitual
cuando el motor no quiere saber nada de integración.

Costo: cada adaptador tiene que implementarla, y no hay una sola forma de hacerlo.

**C. El consumidor consulta por diferencias.** El consumidor guarda la última lectura y pide lo
nuevo desde ahí. El motor tendría que ofrecer `search` con filtro por fecha de modificación.

Costo: hay que agregar `updatedAt` como filtro —hoy no existe: habría que sumarlo a la entidad, a
la tabla `articles` y a los dos adaptadores—, y sigue siendo un barrido.

## Lo que el motor sí puede hacer sin decidir esto

- `updatedAt` en el artículo —hoy no existe—, para que un consumidor pueda pedir "lo que cambió desde X".
- Un filtro por rango de fechas en `search`.

## Consecuencias de no decidirlo

Es el límite que hoy impide integrar inventario sin barridos. No bloquea el catálogo en sí: bloquea
que otro sistema se entere de lo que pasó en el catálogo.
