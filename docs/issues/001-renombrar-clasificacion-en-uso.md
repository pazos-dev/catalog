# Renombrar una clasificación que una categoría declara

**Estado:** pendiente · **Bloquea:** nada hoy · **Decisión:** del dueño

## Contexto

La llave del registro plano se deriva del nombre de la clasificación (`attributeKey`): `Marca` → `marca`, `Peso neto` → `pesoNeto`. Si una clasificación ya está declarada por una categoría y se renombra, la llave de **todos los artículos de esa categoría** cambia de forma sin ningún error: un consumidor que lee `marca` deja de encontrarla.

Hoy esa operación se rechaza con `CLASSIFICATION_RENAME_REFUSED`. Es la opción conservadora, no la solución.

## Las tres políticas posibles

| Política                          | Qué pasa al renombrar                                             | Costo                                                                          |
| --------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Congelar la llave en la categoría | El nombre visible cambia, la llave del registro plano no se mueve | `Category` tiene que guardar la llave calculada al declarar cada clasificación |
| Propagar                          | La llave sigue al nombre en todos los artículos                   | Rompe en silencio a cualquiera que lea esa columna                             |
| Prohibir para siempre             | El rename nunca se permite                                        | Un error de tipeo queda congelado; hay que crear una clasificación nueva       |

Recomendación registrada: **congelar la llave**, porque el DTO ya separa las dos cosas — el id identifica, el nombre etiqueta — y es la única que no rompe datos ni consumidores.

## Criterio de aceptación

- Renombrar cambia el nombre visible en `describe` y en el registro plano solo si la llave se congela.
- Los artículos ya escritos conservan sus llaves.
- `Category` guarda la llave por clasificación declarada, no la recalcula al leer.
- Dos clasificaciones distintas no pueden quedar con la misma llave en una categoría (la guarda que ya existe, ahora contra la llave congelada).
- Re-propagar la llave, si algún día se quiere, es una operación explícita aparte, nunca un efecto del rename.
