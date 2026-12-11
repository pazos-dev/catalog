# Variantes del artículo: decisiones abiertas

**Estado:** pendiente · **Bloquea:** nada hoy · **Decisión:** del dueño

## Contexto

S16-S20 entregaron la variante dentro del artículo: `Article.type` derivado
(`simple` o `variable`), `ArticleVariant` con `id`, `name`, `sku` y los valores de
los atributos que crean variante, sku único en el catálogo con
`ArticleRepository.findByVariantSku` y `SKU_ALREADY_EXISTS`, la variante base
automática y `create`/`update` con `variants`.

Para que la entrega cerrara hubo cuatro decisiones chicas que el pedido no cubría.
Quedan registradas acá, con el costo de cambiarlas, en vez de dispersas en el
código.

## Lo decidido provisoriamente

1. **Formato del sku generado.** Cuando el llamador no informa el sku, el motor lo
   genera con el mismo generador opaco de los ids (`newId()`), así que es único
   pero no tiene estructura comercial (`SKU-…`, secuencia por categoría). Cambiar
   el formato es un helper aparte; el dominio no se toca.
2. **Cuántas variantes admite un artículo simple.** Sin atributos que creen
   variante el motor arma una sola variante base, pero el dominio no rechaza que
   lleguen varias con skus distintos: no se pidió esa regla. Si "exactamente una"
   es el contrato, se agrega en `ArticleGuard`.
3. **Renombrar el artículo no renombra sus variantes.** `variants` es "lo omitido
   conserva su valor actual" y `update` reemplaza el juego solo cuando se informa,
   así que la variante base conserva el nombre anterior al rename. Para que siga al
   artículo, hace falta recordar si el nombre lo generó el motor o lo informó el
   llamador.
4. **Nombre de una variante informada sin nombre propio.** Hereda el del artículo,
   la misma regla que la variante base. La alternativa —componer una etiqueta con
   los valores de los ejes— inventaría un formato que nadie pidió.

## Criterio de aceptación (cuando se decida)

- El sku generado tiene el formato que el dueño elija y un test lo fija.
- Si un artículo simple admite una sola variante, el dominio la rechaza con
  `ARTICLE_INVALID` y hay test de que no se escribe nada.
- Si el nombre de la variante base sigue al artículo, el rename lo propaga sin
  pisar un nombre informado, y el test lo distingue.
