# Reescritura del motor de catálogo

Rama `rewrite/engine-v2`. El motor anterior se borró entero y se reconstruye desde el dominio.
Cada concepto se entrega chico, con sus tests, y se ajusta de a un pedido del dueño.

## Specs

S1. **El dominio vive en `src/core/domain/<concepto>/`.** Corrección del dueño: "primero domain va
dentro de core". Nada de `src/domain/` suelto. Un solo salto de barrel: `src/index.ts` →
`core/domain/index.ts`. Tests espejados en `test/core/domain/<concepto>/`.

S2. **Se arranca por los conceptos, básico y simple.** Pedido: "vas hacr clasification primero
basico y simplie". Se entrega un agregado por vez, sin capas de aplicación alrededor.

S3. **`Attribute` es `id`, `name` y si crea variantes.** Aclaración del dueño: "no options no es
para opcinoes especificas es para decir si este atributo crea una nueva variante o no". Contrato:

- La entidad se llama `Attribute`, no `Classification`.
- Campos: `id`, `name`, `createsVariant` (por defecto `false`).
- `createsVariant: true` significa que cada valor de ese atributo abre una variante nueva del
  producto (`Color` sí, `Marca` no).
- No existe lista de opciones, ni `AttributeOption`, ni `declaresOption`, ni `findOption`.
- No hay invariante sobre el booleano: `createsVariant` no exige nada más.

S4. **Getter para todo, setter para casi nada.** Pedido: "loa get se lao demas atributos ? set no
porque los demas no se deben de poder cambiar". Contrato:

- `id`, `name` y `createsVariant` se leen por getter nativo sobre campo privado
  (`_id`, `_name`, `_createsVariant`); no son campos públicos `readonly`, porque `readonly` solo
  protege al compilador y en runtime `Reflect.set` los pisa.
- `id` y `name` son `private readonly` y no tienen setter.
- El único mutador de la entidad es `setCreatesVariant(boolean)`.
- `Category` sigue el mismo patrón y no tiene ningún mutador.

S5. **La categoría declara atributos.** `Category` guarda `attributeIds` y responde
`declaresAttribute(id)`. El vocabulario es `Attribute` en todo el motor: no queda `classification`
en la superficie pública.

S6. **Sin acoplamiento a persistencia.** Un puerto por agregado
(`AttributeRepository`, `CategoryRepository`); la implementación en memoria vive fuera del dominio,
en `src/infrastructure/`, y es la que habilita `catalog/in-memory`.

## Tasks

| ID  | Specs | Qué entrega                                                                    | Commit      |
| --- | ----- | ------------------------------------------------------------------------------ | ----------- |
| T1  | S1-S2 | Borrado del motor viejo; `Attribute` y `Category` con getters; repo en memoria | `5e14754`   |
| T2  | S5-S6 | Nombres coherentes (`attributeIds`), README real, `odd/` al día                | este commit |

## Log

L1. Pedido original: "a ver vamos por paprtes ahora mismo esta demasiadpc omplejo el motor y no loe
ntiendo. vamos hacerlo nuevo ppruqe has echo demaciada basura. creamos una rama borra todo y vamos
a trabajar en esa."

L2. Corrección de estructura y orden: "primero domain va dentro de core ... y vas hacr clasification
primero basico y simplie. una clase Ateinuto que va a tener id, nombre y opciones. y sus llamados".
El commit del reset se rechazó con un `git reset --soft`.

L3. Aclaración del tercer campo: "no options no es para opcinoes especificas es para decir si este
atributo crea una nueva variante o no".

L4. Acceso y mutabilidad: "ni como acceder a los atributos. ni como modificar si createvariant".
Se agregaron el puerto, la implementación en memoria y `setCreatesVariant`.

L5. "loa get se lao demas atributos ? set no porque los demas no se deben de poder cambiar".

L6. "puedes comitear hasta ahora. y a category le fatan los get tambien". Commit `5e14754`.

L7. "arregla lod e los nombres incoeresntes el readmee y los odd y comitealo". Este documento
reemplaza los dos `odd/tasks/*.md` que describían el motor borrado.
