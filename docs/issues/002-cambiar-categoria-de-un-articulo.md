# Cambiar la categoría de un artículo

**Estado:** pendiente · **Bloquea:** nada hoy · **Decisión:** del dueño

## Contexto

`ArticleCommands.update` acepta `name` y `values`. No acepta `categoryId`: cambiar la categoría de un artículo no está implementado.

No es un campo más, porque **invalida todo lo cargado**. La categoría es la que declara qué clasificaciones aplican, y de ahí dependen:

- los valores descriptivos del artículo;
- los ejes que cubren sus variantes.

Si el artículo se muda a una categoría que no declara alguna de esas clasificaciones, el artículo queda describiéndose con columnas que su categoría no tiene.

## Reglas propuestas

- `changeCategory(articleId, { categoryId })`, **por id**. Nunca por nombre: el nombre no es único y una categoría puede renombrarse.
- Revalidar todo antes de escribir: cada valor descriptivo y cada eje de cada variante tiene que estar declarado por la categoría destino.
- Todo o nada: si algo no encaja, se rechaza y no se toca nada.
- Un artículo sin variantes con ejes puede mudarse sin más si sus valores descriptivos encajan.
- La forma del registro plano cambia (otras columnas). Documentarlo en el error y en la respuesta, porque quien consuma `flatten` tiene que saberlo.

## Criterio de aceptación

- `changeCategory` existe y devuelve el artículo actualizado.
- Rechaza con error tipado cuando la categoría no existe.
- Rechaza cuando la categoría destino no declara una clasificación usada por el artículo o por sus variantes, y deja el artículo intacto.
- Acepta la mudanza cuando todas las clasificaciones usadas están declaradas.
- La categoría vieja queda sin ese artículo y la nueva lo lista.
- Test que verifique que un rechazo no modificó ni el artículo ni las dos categorías.
