# Contrato de borrado del puerto

**Estado:** decidido · **Implementado:** sí · **Decisión:** del dueño

## Contexto

`remove` borra de verdad. No existe `isActive` en ninguna entidad y el motor no distingue entre borrar y desactivar.

La pregunta era si el motor debía manejar un estado activo/inactivo.

## La decisión

**No.** Lo activo y lo inactivo es lógica de interfaz, no del motor. El motor dice "esto ya no está" y **el adaptador decide cómo**: `DELETE` o una marca. Es el mismo reparto que el resto del motor, donde la persistencia entra por tres puertos y no sabe nada de reglas de negocio.

## El contrato del puerto

Vale para los tres puertos —artículo, categoría y clasificación—:

- **Las lecturas devuelven solo entidades vivas.** `findById` y `findAll` no exponen lo borrado. La aplicación nunca ve un inactivo, así que el motor no tiene un solo `if` de estado.
- **`remove` saca la entidad de esa vista.** Cómo lo haga el adaptador es asunto suyo.
- **Para el llamador, borrado y desactivado son lo mismo.** Después de `remove`, `find(id)` devuelve `null`, sea cual sea la implementación.

## Lo que queda del lado del motor

Las guardas de "en uso": `CATEGORY_IN_USE`, `CLASSIFICATION_IN_USE`, `SKU_IN_USE`. Son política de negocio y el adaptador no puede adivinarlas. Puede reforzarlas a nivel base (`ON DELETE RESTRICT`, índice único), pero la decisión y el error tipado son del motor.

## Consecuencias aceptadas

- **No hay reactivación por API.** Si el motor nunca ve inactivos, no puede pedir "reviví este". Recuperar algo borrado es operación de base o de administración. Si algún día se quiere desde el motor, el puerto necesita un `restore` y el motor tiene que conocer los dos estados.
- **El sku de un artículo borrado queda libre.** Es lo deseable —reusar el código de algo cancelado— pero si el adaptador guarda la fila con índice único sobre sku, reactivar choca. Problema del adaptador.
- **La concurrencia no cambia.** `removeIfUnchanged` compara la identidad de la instancia leída: el adaptador tiene que devolver la misma mientras nada cambie.
