# catalog

Reusable catalog engine.

Pure TypeScript, ESM, strict. No runtime dependencies.

The engine owns the catalog only: price and stock belong to inventory. Persistence
is not part of the engine; it is injected through ports, one per aggregate.

> **The engine is being rebuilt from the domain up.** Today it holds the attribute,
> the category and the product aggregates. Variants and the read queries do not
> exist yet; this file describes what is here, not what is planned.

## Model

- `Attribute` describes a product: `id`, `name` and `createsVariant`. With
  `createsVariant: true` every value of that attribute opens a new variant of the
  product — `Color` creates variants, `Marca` does not.
- `Category` groups products and declares which attributes describe them, as
  `attributeIds`.
- `Product` belongs to a category and carries the values that describe it. It
  receives the `Category` and the values `{ attributeId, value }`, and deduces its
  `attributes` from the attributes the category declares: exactly one value per
  declared attribute, in the category's order, whatever order the values arrived
  in. `categoryId` derives from `category.id`. A value for an undeclared
  attribute, a declared attribute without a value and a repeated attribute are
  rejected. The product snapshots the category's attribute list when it is built.

All three are immutable once built: every field is read through a getter and none
has a setter, so an instance already stored in a repository cannot be modified from
the outside. The single mutator in the whole domain is
`Attribute.setCreatesVariant`, because whether an attribute opens variants can
change after it was created. A category or a product changes by building another
one.

## Usage

```ts
import { Attribute, Category, Product } from "catalog";

const color = new Attribute("a-color", "Color", true);
const marca = new Attribute("a-marca", "Marca");

color.createsVariant; // true
marca.createsVariant; // false
color.setCreatesVariant(false); // the only mutable field

const celulares = new Category("cat-cel", "Celulares", [color.id, marca.id]);
celulares.declaresAttribute("a-color"); // true

const product = new Product("p-iphone", "iPhone 14", celulares, [
  { attributeId: marca.id, value: "Apple" },
  { attributeId: color.id, value: "Negro" },
]);

// The category declares color first, so that is the order exposed here.
product.categoryId; // "cat-cel"
product.attributes.map((attribute) => attribute.value); // ["Negro", "Apple"]
```

## Persistence

A port per aggregate. The in-memory implementation of the attribute port ships
under `catalog/in-memory`.

- `AttributeRepository` — `findById`, `findAll`, `save`, `remove`.
- `CategoryRepository` — `findById`, `save`, `remove`. No in-memory
  implementation yet.
- `Product` has no port yet.

```ts
import { Attribute } from "catalog";
import { InMemoryAttributeRepository } from "catalog/in-memory";

const attributes = new InMemoryAttributeRepository();
attributes.save(new Attribute("a-color", "Color", true));

attributes.findAll().map((attribute) => attribute.name); // ["Color"]
attributes.remove("a-color");
attributes.findById("a-color"); // null
```

## Errors

Every rejection is a `DomainError` subclass with a stable `code`, and the message
says what is wrong in Spanish.

| Error                   | `code`              |
| ----------------------- | ------------------- |
| `InvalidAttributeError` | `ATTRIBUTE_INVALID` |
| `InvalidCategoryError`  | `CATEGORY_INVALID`  |
| `InvalidProductError`   | `PRODUCT_INVALID`   |

```ts
new Attribute("a-color", "  ");
// InvalidAttributeError: Atributo inválido: el nombre no puede estar vacío
```

## Scripts

- `pnpm build` — compile `src/` to `dist/` with declarations.
- `pnpm typecheck` — type-check source and tests without emitting.
- `pnpm test` — run the vitest suite.
- `pnpm format:check` — verify prettier formatting.

`pnpm demo` and `pnpm lint` do not run yet: there is no `src/app.ts`, and ESLint
is not wired.

## Pending

- `ProductVariant`, and with it the rule that a variant carries a `sku` and
  nothing else.
- The paginated read queries (`search`), and the `ProductRepository` port with
  them.
- An in-memory `CategoryRepository`, so `catalog/in-memory` covers both ports.
- The `./extensions` export in `package.json` points at nothing until that folder
  comes back.
- `docs/issues/001` to `004` are open domain requirements; `001` is an owner
  decision: whether the attribute key (`attributeKey`) freezes when a category
  declares it, or a rename has to stay forbidden.
