# catalog

Reusable catalog engine.

Pure TypeScript, ESM, strict. No runtime dependencies.

The engine owns the catalog only: price and stock belong to inventory. Persistence
is not part of the engine; it is injected through ports, one per aggregate.

> **The engine is being rebuilt from the domain up.** Today it holds the attribute
> and the category aggregates. Products, variants and the read queries do not
> exist yet; this file describes what is here, not what is planned.

## Model

- `Attribute` describes a product: `id`, `name` and `createsVariant`. With
  `createsVariant: true` every value of that attribute opens a new variant of the
  product — `Color` creates variants, `Marca` does not.
- `Category` groups products and declares which attributes describe them, as
  `attributeIds`.

Both are immutable once built: every field is read through a getter and none has a
setter, so an instance already stored in a repository cannot be modified from the
outside. The single mutator is `Attribute.setCreatesVariant`, because whether an
attribute opens variants can change after it was created. A category changes by
building another one.

## Usage

```ts
import { Attribute, Category } from "catalog";

const color = new Attribute("a-color", "Color", true);
const marca = new Attribute("a-marca", "Marca");

color.createsVariant; // true
marca.createsVariant; // false
color.setCreatesVariant(false); // the only mutable field

const celulares = new Category("cat-cel", "Celulares", [color.id, marca.id]);
celulares.declaresAttribute("a-color"); // true
```

## Persistence

A port per aggregate. The in-memory implementation of the attribute port ships
under `catalog/in-memory`.

- `AttributeRepository` — `findById`, `findAll`, `save`, `remove`.
- `CategoryRepository` — `findById`, `save`, `remove`. No in-memory
  implementation yet.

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

- `Product` and `ProductVariant`, and with them the rule that a variant carries a
  `sku` and nothing else.
- The paginated read queries (`search`) and `ProductRepository`.
- An in-memory `CategoryRepository`, so `catalog/in-memory` covers both ports.
- The `./extensions` export in `package.json` points at nothing until that folder
  comes back.
- `docs/issues/001` to `004` are open domain requirements; `001` is an owner
  decision: whether the attribute key (`attributeKey`) freezes when a category
  declares it, or a rename has to stay forbidden.
