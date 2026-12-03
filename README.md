# catalog

Reusable catalog engine.

Pure TypeScript, ESM, strict. No runtime dependencies.

The engine owns the catalog only: price and stock belong to inventory. Persistence
is not part of the engine; it is injected through ports, one per aggregate.

> **The engine is being rebuilt from the domain up.** Today it holds the attribute,
> the category and the article aggregates, and the paginated category and article
> queries. Variants do not exist yet; this file describes what is here, not what is
> planned.

## Model

- `Attribute` describes an article: `id`, `name` and `createsVariant`. With
  `createsVariant: true` every value of that attribute opens a new variant of the
  article — `Color` creates variants, `Marca` does not.
- `Category` groups articles and declares which attributes describe them, as
  `attributeIds`.
- `Article` belongs to a category and carries the values that describe it. It
  receives the `Category` and the values `{ attributeId, value }`, and deduces its
  `attributes` from the attributes the category declares: exactly one value per
  declared attribute, in the category's order, whatever order the values arrived
  in. `categoryId` derives from `category.id`. A value for an undeclared
  attribute, a declared attribute without a value and a repeated attribute are
  rejected. The article snapshots the category's attribute list when it is built.

All three are immutable once built: every field is read through a getter and none
has a setter, so an instance already stored in a repository cannot be modified from
the outside. The single mutator in the whole domain is
`Attribute.setCreatesVariant`, because whether an attribute opens variants can
change after it was created. A category or an article changes by building another
one.

## Usage

```ts
import { Attribute, Category, Article } from "catalog";

const color = new Attribute("a-color", "Color", true);
const marca = new Attribute("a-marca", "Marca");

color.createsVariant; // true
marca.createsVariant; // false
color.setCreatesVariant(false); // the only mutable field

const celulares = new Category("cat-cel", "Celulares", [color.id, marca.id]);
celulares.declaresAttribute("a-color"); // true

const article = new Article("p-iphone", "iPhone 14", celulares, [
  { attributeId: marca.id, value: "Apple" },
  { attributeId: color.id, value: "Negro" },
]);

// The category declares color first, so that is the order exposed here.
article.categoryId; // "cat-cel"
article.attributes.map((attribute) => attribute.value); // ["Negro", "Apple"]
```

## Persistence

A port per aggregate. Every port ships an in-memory implementation under
`catalog/in-memory`.

- `AttributeRepository` — `findById`, `findAll`, `save`, `remove`.
- `CategoryRepository` — `findById`, `save`, `remove`, `search`.
- `ArticleRepository` — `findById`, `save`, `remove`, `search`.

A port returns promises: a real adapter (SQL, file, HTTP) does not answer on the
spot, so every method is `await`ed.

```ts
import { Attribute } from "catalog";
import { InMemoryAttributeRepository } from "catalog/in-memory";

const attributes = new InMemoryAttributeRepository();
await attributes.save(new Attribute("a-color", "Color", true));

(await attributes.findAll()).map((attribute) => attribute.name); // ["Color"]
await attributes.remove("a-color");
await attributes.findById("a-color"); // null
```

## Application

`CategoryCommands` is the use-case layer for the category aggregate: create,
update and remove. It receives **names**, not ids, and resolves them itself: a
name it already knows is reused, a missing one is created and saved before the
category. Every invariant stays in the domain.

```ts
import { Attribute, CategoryCommands } from "catalog";
import {
  InMemoryAttributeRepository,
  InMemoryCategoryRepository,
} from "catalog/in-memory";

const attributes = new InMemoryAttributeRepository();
await attributes.save(new Attribute("a-marca", "Marca"));
const categories = new CategoryCommands(
  new InMemoryCategoryRepository(),
  attributes,
);

// the id is optional: without it the engine generates one
await categories.create({ name: "Celulares", attributes: ["Marca"] });

// "Color" is created and saved; "Marca" reuses the attribute that exists
await categories.create({
  id: "cat-cel",
  name: "Celulares",
  attributes: ["Marca", "Color"],
});

// the domain is immutable, so an update builds another instance and saves it
await categories.update("cat-cel", { name: "Celulares y tablets" });
await categories.update("cat-cel", { attributes: ["marca", "Modelo"] });

await categories.remove("cat-cel");
```

Attribute names are matched after trimming and lowercasing, so `" MARCA "`
reuses an existing `Marca`. An omitted field keeps its current value, and an
omitted `attributes` never resolves names: the category keeps the ids it already
declared. Each command reads the attribute port at most once (`findAll()`,
indexed in memory) and checks the category id for collisions only when the
caller supplied it, after the category was built and validated. A missing category throws
`CATEGORY_NOT_FOUND`; creating an
id that already exists throws `CATEGORY_ALREADY_EXISTS` before any attribute is
written; a blank name, a blank id or a blank attribute name fails with the
`CATEGORY_INVALID` or `ATTRIBUTE_INVALID` domain error and nothing is written.
Because the collision check runs after validation, an invalid entry never reaches
the repository and the answer does not reveal whether the id exists.
Validation lives in the domain and runs once, in the `Category` constructor:
the command builds the category first and only then saves the attributes it
created, so a rejection never leaves half-written attributes behind.

`ArticleCommands` is the use-case layer for the article aggregate, with the same
three cases. The category arrives by **id** — its name is neither unique nor
stable — and the values arrive as `{ attribute, value }`, where `attribute` is an
attribute **name**. It never creates attributes: attributes are internal to the
engine, so a name it does not know is `ATTRIBUTE_NOT_FOUND`. Which attributes the
category declares, which value is missing and which attribute repeats stay a
domain rule, rejected with `ARTICLE_INVALID`. Creating an id that already exists
throws `ARTICLE_ALREADY_EXISTS` and overwrites nothing; as in the category, the
collision is checked after the article was built and validated.

```ts
import { Attribute, Category, ArticleCommands } from "catalog";
import {
  InMemoryAttributeRepository,
  InMemoryCategoryRepository,
  InMemoryArticleRepository,
} from "catalog/in-memory";

const attributes = new InMemoryAttributeRepository();
await attributes.save(new Attribute("a-marca", "Marca"));
const categories = new InMemoryCategoryRepository();
await categories.save(new Category("cat-cel", "Celulares", ["a-marca"]));
const articles = new ArticleCommands(
  new InMemoryArticleRepository(),
  categories,
  attributes,
);

// the id is optional: without it the engine generates one
await articles.create({
  id: "p-1",
  name: "iPhone 14",
  categoryId: "cat-cel",
  values: [{ attribute: " marca ", value: "Apple" }],
});

// the name changes; values and category are kept
await articles.update("p-1", { name: "iPhone 15" });

// `values` replaces the whole set and `categoryId` moves the article, and the
// domain validates both against the attributes the new category declares
await articles.update("p-1", {
  categoryId: "cat-cel",
  values: [{ attribute: "Marca", value: "Samsung" }],
});

await articles.remove("p-1");
```

The whole entry is copied before the first `await`, so a caller cannot change it
mid-flight. `undefined` means omitted and keeps the current value; `null` is not
an omission and fails with `ARTICLE_INVALID`. Names are matched after trimming
and lowercasing, with the same rule as the category, and the attribute port is
read at most once (`findAll()`, indexed in memory) and only when values arrived.
A missing category is `CATEGORY_NOT_FOUND` and a missing article
`ARTICLE_NOT_FOUND`. Everything is resolved in memory and the `Article` is built
— the single validation — before anything is written.

## Queries

`CategoryQueries` is the read side of the category aggregate: one operation,
`search`, and no mutation at all. It receives the `CategoryRepository` and returns
`Category` entities, without a DTO or a mapper, and it never resolves nor creates
attributes.

```ts
import { CategoryQueries } from "catalog";
import { InMemoryCategoryRepository } from "catalog/in-memory";

const categories = new CategoryQueries(new InMemoryCategoryRepository());

const page = await categories.search({ text: "celu" });
page.items; // the matching categories, ordered by name, ignoring case and accents
page.total; // every category of the same filter, not the returned window
page.offset; // 0
page.limit; // 20

await categories.search({ text: "celu", page: { offset: 20, limit: 10 } });
```

`limit` defaults to 20 and is valid from 1 to 100; `offset` defaults to 0 and
cannot be negative. Both must be integers: anything else fails with
`PAGE_INVALID` and nothing is clamped. A page past the total returns empty `items`
and leaves `total` untouched, which is not an error. The filter and the window
travel to the port, so a real adapter resolves them instead of the application
reading everything. `foldText` (lowercase, no accents) is the single folding rule
behind the text filter and the ordering, and ties break by `id` so pages are
stable.

`ArticleQueries` is the read side of the article aggregate over the article
port: one `search`, `Article` entities, no DTO, and no read of the category or
the attribute ports. It reports the filtered total and the catalog total
separately.

```ts
import { ArticleQueries } from "catalog";
import { InMemoryArticleRepository } from "catalog/in-memory";

const articles = new ArticleQueries(new InMemoryArticleRepository());

const page = await articles.search({ text: "iphone", page: { limit: 10 } });
page.items; // the matching articles, ordered by name, ignoring case and accents
page.total; // every article of the same filter
page.catalogTotal; // every article of the catalog, filter aside
```

## Errors

Every rejection is a `DomainError` or an `ApplicationError` subclass with a
stable `code`, and the message says what is wrong in Spanish.

| Error                        | `code`                    | Layer       |
| ---------------------------- | ------------------------- | ----------- |
| `InvalidAttributeError`      | `ATTRIBUTE_INVALID`       | domain      |
| `InvalidCategoryError`       | `CATEGORY_INVALID`        | domain      |
| `InvalidArticleError`        | `ARTICLE_INVALID`         | domain      |
| `CategoryNotFoundError`      | `CATEGORY_NOT_FOUND`      | application |
| `CategoryAlreadyExistsError` | `CATEGORY_ALREADY_EXISTS` | application |
| `ArticleNotFoundError`       | `ARTICLE_NOT_FOUND`       | application |
| `ArticleAlreadyExistsError`  | `ARTICLE_ALREADY_EXISTS`  | application |
| `AttributeNotFoundError`     | `ATTRIBUTE_NOT_FOUND`     | application |
| `InvalidPageError`           | `PAGE_INVALID`            | application |

```ts
new Attribute("a-color", "  ");
// InvalidAttributeError: Atributo inválido: el nombre no puede estar vacío
```

## Scripts

- `pnpm build` — compile `src/` to `dist/` with declarations.
- `pnpm typecheck` — type-check source and tests without emitting.
- `pnpm test` — run the vitest suite.
- `pnpm format:check` — verify prettier formatting.

`pnpm lint` does not run yet: ESLint is not wired.

## Pending

- `ArticleVariant`, and with it the rule that a variant carries a `sku` and
  nothing else.
- Application commands for attributes; only category and article have them.
- Cross-aggregate referential integrity stays a database concern. A category
  receives attribute names and the application layer resolves or creates them
  with a single read, so a missing attribute is not an error there. An article
  receives attribute names as well, but it never creates them: a name the engine
  does not know is `ATTRIBUTE_NOT_FOUND`. The real integrity remains the database
  foreign key.
- `docs/issues/001` to `004` are open domain requirements; `001` is an owner
  decision: whether the attribute key (`attributeKey`) freezes when a category
  declares it, or a rename has to stay forbidden.
