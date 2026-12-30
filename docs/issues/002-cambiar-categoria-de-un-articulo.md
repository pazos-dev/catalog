# Cambiar la categoría de un artículo

**Estado:** resuelto · **Entregado en:** T11, commit `45edcbf` · **Decisión:** del dueño

**Revisado contra el motor v2.** El pedido se resolvió sin una operación
`changeCategory` (ver “Cómo quedó”) y el “registro plano” —`flatten`— ya no
existe: los valores se guardan como `{ attributeId, value }`.

## Contexto

`ArticleCommands.update` acepta `name`, `values`, `variants` y `categoryId`. El cambio de categoría está implementado: se resuelve la categoría destino **por id** y `resolve` revalida cada valor descriptivo y cada eje de cada variante contra ella.

No es un campo más, porque **invalida todo lo cargado**. La categoría es la que declara qué clasificaciones aplican, y de ahí dependen:

- los valores descriptivos del artículo;
- los ejes que cubren sus variantes.

Si el artículo se muda a una categoría que no declara alguna de esas clasificaciones, el artículo queda describiéndose con columnas que su categoría no tiene.

## Reglas propuestas

- `changeCategory(articleId, { categoryId })`, **por id**. Nunca por nombre: el nombre no es único y una categoría puede renombrarse. (No se implementó así: ver “Cómo quedó”.)
- Revalidar todo antes de escribir: cada valor descriptivo y cada eje de cada variante tiene que estar declarado por la categoría destino.
- Todo o nada: si algo no encaja, se rechaza y no se toca nada.
- Un artículo sin variantes con ejes puede mudarse sin más si sus valores descriptivos encajan.
- El conjunto de valores y ejes válidos cambia, porque la categoría destino declara
  otras clasificaciones. El rechazo tiene que nombrar cuál no encaja, porque quien
  consume necesita saber qué corregir.

## Criterio de aceptación

- `update` acepta `categoryId` y devuelve el artículo actualizado.
- Rechaza con `CATEGORY_NOT_FOUND` cuando la categoría no existe.
- Rechaza con `ARTICLE_INVALID` cuando la categoría destino no declara una
  clasificación usada por el artículo o por sus variantes, y deja el artículo
  intacto.
- Acepta la mudanza cuando todas las clasificaciones usadas están declaradas.
- La categoría vieja deja de ser la del artículo y la nueva pasa a serlo. **No**
  hay lista de artículos por categoría: la API de lectura está fuera del motor por
  decisión del dueño (L28), así que “la nueva lo lista” lo resuelve quien consuma
  el adaptador.
- Test que verifique que un rechazo no modificó ni el artículo ni las dos categorías.

## Cómo quedó

Resuelto en T11 (`45edcbf`) sin operación aparte: `UpdateArticleInput` acepta `categoryId?`, `update`
resuelve la categoría destino por id y `resolve` revalida valores descriptivos y ejes de cada variante
contra la categoría resultante. Cuando `categoryId` se omite, se conserva el actual y se revalida
igualmente, porque la categoría pudo sumar un atributo.

Queda fuera, por decisión del dueño: listar los artículos de una categoría. La API de lectura del motor
está fuera de alcance (L28) y ese listado lo resuelve quien consuma el adaptador.
