# El producto crea sus variantes

El motor deja de pedirle la grilla al consumidor: `create` arma el arreglo de variantes desde las
clasificaciones que declaran variar, y lo devuelve adentro del producto.

## Specs

S1. **Las variantes son un arreglo del producto, y el motor las crea.** Pedido: "crear una grilla es
innecesario comoeltamente directamente producto tiene que cresr sus variantes y deveolver un areay
de ellas es la forma mas facil de trbajar". Contrato:

- `create` devuelve el `Product` con `variants` ya materializado; el consumidor no arma nada.
- No existe vocabulario de grilla en la superficie pública: ninguna firma recibe `axes`, ni ejes,
  ni combinaciones.

S2. **La clasificación declara que crea variantes.** Pedido: "se mantienen las clasificaciones que
indican que esto crea una variante y el motor loninterpreta simpel". Contrato:

- `Classification` suma `varies: boolean` (por defecto `false`).
- `varies: true` exige al menos una opción declarada: sin opciones no hay variantes que crear.
- `create` y `update` de clasificación aceptan `varies`; un campo omitido conserva el actual.
- La categoría no cambia: sigue declarando qué clasificaciones describen sus productos.

S3. **`create` materializa el cartesiano de las clasificaciones que varían.** Contrato:

- Las variantes se arman con el producto cartesiano de las opciones de cada clasificación `varies`
  declarada por la categoría del producto.
- Id de la variante: `${productId}:${optionIds.join("+")}`, en el orden de las clasificaciones.
- Sku: el sku semilla seguido de la llave de cada opción (`attributeKey(nombre).toUpperCase()`),
  separados por `-`; el semilla lo compone la política o lo informa el llamador.
- Una clasificación sin marcar, o sin opciones, no crea variantes.
- Si la categoría no declara ninguna clasificación `varies`, el producto nace con una sola variante
  que lleva el sku semilla y el id del producto.
- Todo en una sola escritura: o se guarda el producto completo con sus variantes o no se guarda.

S4. **Se retiran del consumidor las tres puertas que armaban variantes.** Contrato:

- Desaparecen `addVariant`, `generateVariants` y `expandGrid`, junto con `AddVariantInput`,
  `GenerateVariantsInput`, `VariantAxisInput` y los errores de grilla que sólo ellos usaban.
- El consumidor no informa sku ni id de variante: los compone el motor.

S5. **`refreshVariants(productId)` rehace el arreglo sin perder nada.** Contrato:

- Vuelve a materializar el cartesiano desde la categoría actual y agrega las combinaciones que
  falten; nunca borra una variante existente.
- Se usa cuando una clasificación suma una opción después de creado el producto.
- Nota: el dueño no fijó esta operación; es la lectura del agente de la consecuencia "cuando una
  clasificación gana una opción, los productos ya creados no cambian solos". Queda a revisión.

S6. **Lo que no cambia.** `update`, `updateVariant`, `removeVariant`, `remove` y todas las consultas
siguen como están. `values` sigue siendo lo descriptivo del producto, y una clasificación no puede
ser descriptiva y eje a la vez.

S7. **Docs, demo y tests al día.** `README.md` y `src/app.ts` muestran el contrato nuevo. Tests con
descripciones en español, primero en rojo.

## Tasks

| ID  | Specs  | Ruta   | Commit                                                                               |
| --- | ------ | ------ | ------------------------------------------------------------------------------------ |
| T1  | S2     | worker | `varies` en `Classification` y su guard, aceptado por create/update de clasificación |
| T2  | S1, S3 | worker | `create` materializa las variantes y las devuelve en el producto                     |
| T3  | S5     | worker | `refreshVariants` reusa la misma materialización y sólo agrega                       |
| T4  | S4, S6 | worker | retiro de `addVariant`, `generateVariants`, `expandGrid` y sus DTOs/errores          |
| T5  | S7     | worker | README, demo y ajuste de tests                                                       |

## Log

L1. "a ver primero volvemos a lo que estabamos y te digo la forma en la que lonhaces haora esta mal
crear una grilla es innecesario comoeltamente directamente producto tiene que cresr sus variantes y
deveolver un areay de ellas es la forma mas facil de trbajar nos e porque comolicaste tanto todo"

L2. "pla logica es simple. se crea el peoducto y las variantes son un arreglo de este mas nada simole
y utlizable y acoplable a todo. se mantienen las clasificaciones que indican que esto crea una
variante y el motor loninterpreta simpel no?"

L3. Estado previo: `main` en `72a2815`, con `expandGrid` recién commiteado; ese commit queda
reemplazado por este cambio.
