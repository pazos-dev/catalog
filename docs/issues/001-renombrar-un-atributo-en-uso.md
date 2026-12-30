# Renombrar un atributo que una categoría declara

**Estado:** pendiente · **Bloquea:** nada hoy · **Decisión:** del dueño

**Reescrito contra el motor v2.** La versión anterior describía el motor borrado:
hablaba de `attributeKey`, del registro plano, de `describe`, de `flatten` y de
`CLASSIFICATION_RENAME_REFUSED`. Nada de eso existe en `src/`; lo que sigue es el
estado real y la versión vieja queda resumida al final como historia.

## Contexto

En el motor actual la identidad no se deriva del nombre:

- un `Attribute` se identifica por `id`;
- los valores de un artículo y de una variante se guardan como
  `{ attributeId, value }`, y una categoría declara los atributos que aplica como
  `attributeIds`.

El nombre es sólo etiqueta. `normalizeName` lo recorta y deriva una clave
(`Marca` → `marca`) **para comparar nombres en la entrada de los comandos**, no
para guardar ni para indexar: es lo que hace que `" MARCA "` reutilice el atributo
`Marca` (`src/core/application/shared/normalizeName.ts`).

Consecuencia: renombrar un atributo no puede mover ninguna llave guardada. Nada
escrito apunta al nombre, así que un consumidor no deja de encontrar un valor
porque la etiqueta cambió.

Lo que sí queda abierto es que **el motor no tiene capa de aplicación de
atributos**: `AttributeCommands` no existe, y la decisión de administrar el
atributo desde las demás capas está registrada en
`odd/tasks/reescritura-del-motor.md` (L28). Hoy renombrar es escribir directo al
puerto —`AttributeRepository.save` con otra instancia, porque la entidad es
inmutable— y no una operación del motor.

## La pregunta

¿El motor ofrece el rename de un atributo como operación de primera clase —como sí
lo tiene la categoría con `CategoryCommands.update`— o lo deja en manos del
adaptador y del consumidor?

## Criterio de aceptación (cuando se decida)

- Un rename cambia la etiqueta y ningún `attributeId`: los artículos ya escritos
  conservan sus valores y siguen encontrándose.
- La operación no puede dejar una categoría declarando un `attributeId` que ya no
  existe. Quitar un atributo declarado se rechaza en PostgreSQL por la clave
  foránea (S13) y se acepta en memoria, así que un rename que construya otra
  instancia no puede cambiar el `id`.
- Si el rename se resuelve fuera del motor, este documento lo dice y explica por
  qué.

## Historia

La versión anterior de este pedido era sobre congelar `attributeKey` en la
categoría: la llave del registro plano se derivaba del nombre, así que renombrar
movía la llave de todos los artículos de esa categoría y la operación se rechazaba
con `CLASSIFICATION_RENAME_REFUSED`. El registro plano y la llave derivada del
nombre no existen en el motor v2: guardar `{ attributeId, value }` resuelve el
problema de raíz, y `normalizeName` sólo compara nombres de entrada.
