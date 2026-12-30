# catalog

Reusable catalog engine.

Pure TypeScript, ESM, strict. The engine has no runtime dependencies; only the
`catalog/postgres` adapter needs `pg`.

The engine owns the catalog only: price and stock belong to inventory. Persistence
is not part of the engine; it is injected through ports, one per aggregate.

> **The engine is being rebuilt from the domain up.** Today it holds the attribute,
> the category, the article — with its variants — and the compatibility aggregates,
> their use cases, and the paginated article, category and compatibility queries,
> over an in-memory and a PostgreSQL adapter. This file describes what is here, not
> what is planned.

## Model

- `Attribute` describes an article: `id`, `name` and `createsVariant`. With
  `createsVariant: true` every value of that attribute opens a new variant of the
  article — `Color` creates variants, `Marca` does not.
- `Category` groups articles and declares which attributes describe them, as
  `attributeIds`.
- `Article` belongs to a category and carries the values of the attributes that do
  not create variants. It receives the `Category`, the attribute definitions the
  engine resolved from it and the values `{ attributeId, value }`, and deduces its
  `attributes` from them: exactly one value per fixed declared attribute, in the
  category's order, whatever order the values arrived in. `categoryId` derives
  from `category.id`. A value for an undeclared attribute, a declared attribute
  without a value, a repeated attribute, a variant value among the article values
  and a fixed value inside a variant are rejected. The article snapshots the
  category's attribute list when it is built.
- `Article.type` is derived, never informed: `variable` when the category declares
  at least one attribute with `createsVariant: true`, `simple` otherwise.
- `Article.variants` holds the commercial presentations: an `ArticleVariant` has its
  own `id`, `name`, `sku` and the values of the variant attributes, one per
  attribute and in the category's order. The list is frozen and never empty: with
  no variant attributes the engine builds one base variant. The article has no sku
  of its own; the commercial code lives in each variant, also in the single
  variant of a simple article.
- A variant `sku` cannot be empty and cannot repeat inside the same article. Being
  unique across the whole catalog is the repository's guarantee: the adapter
  rejects the write with `SkuAlreadyExistsError` when the sku already belongs to
  another article.
- `Compatibility` states which equipment an article serves. `effect` is
  `"include"` or `"exclude"` and `target` is a list of `{ attributeId, value }`
  pairs that must **all** match, so `[{Marca, Samsung}, {Modelo, A02}]` does not
  cover the Xiaomi A02. An empty `target` means every equipment, which is how
  "serves almost all" becomes a couple of statements instead of a list of two
  hundred. It is not a field of the article: it has its own port, its own use
  cases and its own lifecycle, and an article holds as many statements as
  equipment it wants to cover.

All four are immutable once built: every field is read through a getter and none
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

const article = new Article({
  id: "p-iphone",
  name: "iPhone 14",
  category: celulares,
  attributes: [color, marca],
  // The values of the fixed attributes stay in the article.
  values: [{ attributeId: marca.id, value: "Apple" }],
  // Every variant carries its own id, name and sku, plus the variant values.
  variants: [
    {
      id: "v-negro",
      name: "iPhone 14 Negro",
      sku: "SKU-NEGRO",
      attributes: [{ attributeId: color.id, value: "Negro" }],
    },
  ],
});

article.categoryId; // "cat-cel"
article.type; // "variable"
article.attributes.map((attribute) => attribute.value); // ["Apple"]
article.variants.map((variant) => variant.sku); // ["SKU-NEGRO"]
```

## Persistence

A port per aggregate. Every port ships an in-memory implementation under
`catalog/in-memory`.

- `AttributeRepository` — `findById`, `findAll`, `save`, `remove`.
- `CategoryRepository` — `findById`, `save`, `remove`, `search`.
- `ArticleRepository` — `findById`, `stateOf`, `findByVariantSku`, `insert`,
  `update`, `remove`, `search`. Every stored article carries a **revision**: `insert`
  stores it at 1 and `update` writes the next one. `stateOf` answers the article
  plus its revision, for whoever is about to write; `findById` stays for readers,
  and the article query does not need a revision. `update` demands the revision the
  writer read, `expectedRevision`, and refuses before writing in a fixed order: an
  absent id is `ARTICLE_NOT_FOUND`, a revision that is not the stored one is
  `ARTICLE_STALE`, and only then a sku that already belongs to another article is
  `SkuAlreadyExistsError`. A stale snapshot is judged first because that sku may be
  taken precisely by the change the other writer made, so judging the content of an
  old snapshot would confuse (S6). With the revision up to date the sku is judged
  as before, and the skus of the article itself do not count, because an update
  replaces the whole set while they still exist. Every write checks and writes in
  the same tick, before touching a single index, so two concurrent creates of the
  same id cannot both pass. The in-memory adapter keeps a `sku → id` index,
  refreshes it on every write and releases it on remove; a real adapter enforces
  both guarantees with unique indexes. `findByVariantSku` answers which article
  owns a variant sku.
- `CompatibilityRepository` — `findById`, `findByArticleId`, `findMatching`,
  `insert`, `remove`, `removeByArticleId`. `insert` rejects a repeated statement
  with `COMPATIBILITY_ALREADY_EXISTS` — the same article and effect over the same
  folded target, in any order — before touching an index, and `remove` rejects an
  absent id with `COMPATIBILITY_NOT_FOUND`. `findMatching` answers which
  statements cover an equipment; it takes no window, because the verdict is a
  domain rule and the window cannot be cut before it is resolved. The in-memory
  adapter keeps an `article → ids` index, a `pair → ids` index, a `signature → id`
  index for the duplicate and the set of empty targets, so no read walks the whole
  catalog.

The in-memory adapter is a double for the engine's rules, not for the schema's, and
it does not enforce two guarantees the PostgreSQL schema adds. The first is the
catalog-wide uniqueness of a variant `id`: in memory only `id → article` and
`sku → id` are indexed, so a variant id repeated across two articles is accepted
there and rejected by the primary key of `article_variants`; S9 asks the in-memory
adapter to reproduce it as a technical failure, and today it does not. The second
is the refusal to delete a category that still has articles, or an attribute a
category declares: PostgreSQL rejects both through the foreign keys, and the
in-memory adapter accepts them by decision (S13).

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

## PostgreSQL

`catalog/postgres` implements the same four ports against PostgreSQL. `Catalog` is the
entry point: it opens the connection and hands back the adapters, so the connection and
the calls live in one place.

```ts
import { Catalog } from "catalog/postgres";

const catalog = Catalog.open({ connectionString });

await catalog.createSchema();

const articles = catalog.articles();
const categories = catalog.categories();
const attributes = catalog.attributes();
const compatibilities = catalog.compatibilities();

await catalog.close();
```

`Catalog.open` builds a pool whose `search_path` holds the four schemas of the catalog;
`Catalog.withPool(pool, catalogName)` does the same over a pool the caller owns, and
`Postgres.articles(pool)` — with its three siblings — still builds an adapter directly
when that is all you need.

A catalog is **one schema per domain** — `attributes`, `categories`, `articles` and
`compatibilities` — named `<catalogName>_<domain>`, with `catalog` as the default name.
Each domain keeps its DDL, its indexes and, when they become necessary, its triggers and
views in its own folder and its own namespace, at the price of no query change: the
adapters use unqualified table names, so only the pool's `search_path` knows the schemas
(see `odd/tasks/esquemas-por-dominio.md`).

`createSchema` is the whole schema story: **there are no migrations.** It drops the four
schemas if they exist and builds them again from the DDL shipped in the package — one
`.sql` per domain in `src/postgres/schemas/`, compiled into the module by
`pnpm generate:sql`, so the published package still carries only JavaScript. The schemas
are created in dependency order, because a schema may only reference schemas that already
exist. That reset is acceptable only on a test database — there is no data to preserve.
Called on a database with real rows, it deletes them.

Because that reset is irreversible, the name is guarded. `createSchema` accepts only
lower-case identifiers and always refuses `public`, `pg_catalog`, `information_schema`
and every `pg_*` schema. The destructive reset runs only on a name that starts with
`catalog_test_`; any other name needs the explicit option
`{ confirmDestructiveReset: true }`. A rejected name is a `RangeError`: it is the
caller's argument, judged before the database is touched, so nothing in the store failed.
The same validation is exported as `assertSchemaName(name)`, so a caller can reject a name
before putting it in a connection's `search_path`; `assertCatalogName(name)` adds the
bound that keeps the `_compatibilities` suffix inside PostgreSQL's 63-byte identifier.

Before dropping anything, `createSchema` reads the pool's `search_path` and aborts
unless its first four entries are the catalog's schemas, in creation order. The check runs
before the drop, not after: a later check would arrive when the damage is already done. It
reads `search_path` rather than `current_schema()` because the latter is `null` before
the schema exists. When they disagree it throws `PostgresSchemaMismatchError`
(`POSTGRES_SCHEMA_MISMATCH`) and drops nothing. The reset also sets `lock_timeout` and
`statement_timeout` for its transaction, so a schema in use fails instead of holding the
pool.

Because the DDL and every query use unqualified table names, the pool's
`search_path` decides which schemas are used; that is why the reset verifies it. A
write transaction that cannot close cleanly — a failed `commit` or `rollback` —
destroys its connection instead of returning it to the pool with an open or
aborted transaction, and the original error is never replaced by the rollback's.
It throws `PostgresTransactionCloseError` (`POSTGRES_TRANSACTION_CLOSE`) with the
original error as its `cause`. Every rejection the adapter translates carries the
driver error as its `cause`, so the PostgreSQL `code` is never lost.

The schema owns the references between aggregates: `articles.category_id`
references `categories (id)` and `category_attributes.attribute_id` references
`attributes (id)`, both without cascade. Deleting a category that still has
articles, or an attribute a category declares, is rejected with an error that
names it; the in-memory adapter accepts both deletions, because the rule is the
schema's and not the engine's (S13). Lists inside an aggregate — values, variants, a variant's values and a
statement's target — belong to their parent and are deleted with it.

The article revision is a column (see `odd/tasks/actualizacion-optimista.md`) and
the compare-and-swap is a single `update ... where id = $1 and revision = $2`, so
reading the revision and writing it in two steps cannot happen and a concurrent
change cannot be lost. Writes run in a transaction: when the sku check fails after
the compare-and-swap, the rollback reverts the revision too.

Text folding is not delegated to the database. The adapter stores `foldText(name)`
beside the name and filters and orders by that column, so search agrees with the
in-memory adapter exactly and does not depend on `unaccent` or the installation's
dictionary.

`createSchema` installs the `pg_trgm` extension when it is missing, in `public` — which
the reset never drops, so parallel catalogs share it — and the article DDL then creates
the GIN index `articles_name_folded_trgm` over `(name_folded gin_trgm_ops)`. The opclass
is named with the extension's **real** schema, read from `pg_extension.extnamespace`,
instead of unqualified: `pg_trgm` may live in a schema that is not in the connection's
`search_path` — on this machine it lives in another one — and the unqualified
`create index` fails with `42704` there. When the extension is already installed
anywhere, `if not exists` leaves it where it is. The index is speed only: without it the
token search is still correct, and dropping it changes nothing but the plan.

The keyset comparison carries `COLLATE "C"` on its parameters
(`(name_folded, id) > ($1 collate "C", $2 collate "C")`). It is not decoration: without
it the planner stops using `articles_name_folded` as a range and compares every row —
`Index Cond` in `EXPLAIN` against a plain `Filter` — which is the difference the
measurements in `odd/tasks/search-tokens-cursor.md` record between 3,5 ms and 93 ms per
page at a million articles.

Ids are stored and indexed as `text`, not `uuid`, and that is a deliberate
decision with a price: at 100k rows a `uuid` column inserts about 2,8 times cheaper
and its index is roughly 3,5 times smaller (2,2 MB against 7,9 MB). The engine
takes any non-empty id from the caller — the tests use `"p-1"` — so a `uuid` column
would narrow a contract that is not the adapter's to narrow. Revisit it if a
deployment reaches that volume with engine-generated ids only. List order — article values, variants, each variant's values and a
statement's target — lives in a `position` column and is read back with
`ORDER BY`.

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
category declares, which value is missing, which attribute repeats and which value
belongs to which side of the article stay a domain rule, rejected with
`ARTICLE_INVALID`.

When nothing is said about variants, the engine builds the base one: a generated
id, the article name, a generated sku and no attributes. Selecting the variants is
the caller's job — the engine never invents combinations — so an article whose
category has variant attributes fails with `ARTICLE_INVALID` unless the variants
arrive. Creating an id that already exists throws `ARTICLE_ALREADY_EXISTS`, a sku
another article already owns throws `SKU_ALREADY_EXISTS`, and neither overwrites
anything. Both collisions are refused by the repository: the article is built and
validated first, and the write is the only place where the catalog-wide state
exists, so `insert` rejects a taken id and `update` rejects an absent one while it
checks and writes in the same tick — the `await` between the command's own read
and its write is exactly the window that is now closed. `update` still reads the
stored article before writing, because it needs it to keep the omitted fields, and
the adapter demands it again. The article being updated is excluded from the sku
check because its own skus still exist while the update is written.

In `update` a variant is identified by its `id`: an informed variant **with** `id`
is the one already stored, so it keeps its id, its name, its sku and its values
unless the input informs them, and an `id` the article does not have is
`VARIANT_NOT_FOUND` — the caller does not invent identities. A variant informed
**without** `id` is new: the engine generates its id and, if the sku is omitted,
its sku, and its name defaults to the article name. The informed list fixes the
resulting set, so the stored variants left out are removed.

`update` demands the revision the editor read. The editor calls
`stateOf(id)` — the article **and** its revision — shows the form with that
snapshot, and sends `{ expectedRevision }` together with the changes: the adapter
compares it with the stored revision in the same tick that it writes, so two
writers never overwrite each other. A revision that is no longer the stored one
throws `ARTICLE_STALE` and nothing is written; the caller re-reads the state and
shows the new snapshot. The revision belongs to the **whole article**, not to a
field or a variant, so any other change in between — a rename, a variant added,
removed, renamed or moved to another sku — invalidates the snapshot just the same.

A retry of an update that already landed is **not** a conflict: when the adapter
reports `ARTICLE_STALE`, the command re-reads the state and rebuilds the candidate
from that fresh article with the same input — the update is partial, so what the
input omits keeps what is stored — and compares it with the stored article: same
name, same category, the same values in order, and the same variants in order with
their names and values. Equal means that same update is already applied, so it
returns the stored article and writes nothing; different is a real conflict and the
`ARTICLE_STALE` stands. Generated variant identity is never compared: a variant
informed without id or sku gets a new one on every rebuild, which would turn every
retry into a conflict. If the fresh snapshot no longer accepts the input — the
variant it moved is gone — the stale error also stands.

Declared limit (S7): moving a variant from one article to another is **not
atomic**. There is no transfer operation: it is two updates — remove it from one
article, add it to the other — and in between the sku is free, so another writer
can take it. The engine has no unit of work across writes and the revision does not
fix that; a transfer, when needed, goes as an explicit operation with the same
warning.

Creating with an explicit id is **idempotent by content**: a retry of the same
request returns the stored article and writes nothing, while the same id with a
different content keeps failing with `ARTICLE_ALREADY_EXISTS`. "Same request"
compares what the caller informed — name, category, the article values and every
variant's values, per attribute and as a multiset, on the article already resolved
— and never what the engine generated: a variant id or sku counts only when the
input carried one, because the engine generates a new one on every call, so
comparing them would turn every retry into a conflict. Those fields are also not
judged as loose sets: each informed variant is paired, by its resolved values,
with the stored variant that carries them, and the informed id, sku and name are
demanded on that same stored variant, so crossing them between two variants of the
article is still a conflict. One stored variant satisfies at most one informed
variant, and the ones carrying more identity pick first. The predicate lives in
`articleIdempotency.ts`, next to the command, because judging a retry needs the
caller's input as well as the stored and the freshly built article; the command
copies what the caller informed — the article values and every variant's values,
not just the variant identity — before its first `await`, so a caller mutating its
own input while the command waits cannot turn a real conflict into a retry.
Declared limit:
two **simultaneous** identical creates are not idempotent
between them — one wins and the other gets `ARTICLE_ALREADY_EXISTS`; idempotency
covers retries, and `insert` still gives the hard guarantee. Without an id nothing
is a retry: every call is a new article.

```ts
import { Attribute, Category, ArticleCommands } from "catalog";
import type { UpdateArticleInput } from "catalog";
import {
  InMemoryAttributeRepository,
  InMemoryCategoryRepository,
  InMemoryArticleRepository,
} from "catalog/in-memory";

const attributes = new InMemoryAttributeRepository();
await attributes.save(new Attribute("a-marca", "Marca"));
await attributes.save(new Attribute("a-talle", "Talle", true));
const categories = new InMemoryCategoryRepository();
await categories.save(new Category("cat-cel", "Celulares", ["a-marca"]));
await categories.save(new Category("cat-ropa", "Ropa", ["a-marca", "a-talle"]));
const articleRepository = new InMemoryArticleRepository();
const articles = new ArticleCommands(articleRepository, categories, attributes);

/**
 * What an editor does: read the state — the article and its revision — and then
 * demand that revision, so a snapshot from before someone else's change is
 * rejected with `ARTICLE_STALE` instead of overwriting it.
 */
const edit = async (id: string, input: UpdateArticleInput) => {
  const state = await articleRepository.stateOf(id);

  if (state === null) {
    throw new Error(`no existe el artículo ${id}`);
  }

  return articles.update(id, input, { expectedRevision: state.revision });
};

// the id is optional: without it the engine generates one
await articles.create({
  id: "p-1",
  name: "iPhone 14",
  categoryId: "cat-cel",
  values: [{ attribute: " marca ", value: "Apple" }],
});

// the same create again is a retry of the same request: it returns the stored
// article and writes nothing, even with the values in another order
await articles.create({
  id: "p-1",
  name: "iPhone 14",
  categoryId: "cat-cel",
  values: [{ attribute: "Marca", value: "Apple" }],
});

// the name changes; values and category are kept
await edit("p-1", { name: "iPhone 15" });

// `values` replaces the whole set and `categoryId` moves the article, and the
// domain validates both against the attributes the new category declares
await edit("p-1", {
  categoryId: "cat-cel",
  values: [{ attribute: "Marca", value: "Samsung" }],
});

// variants arrive by attribute name too; in create their ids, names and skus are
// optional and the engine fills in what is missing
await articles.create({
  id: "p-2",
  name: "Remera",
  categoryId: "cat-ropa",
  values: [{ attribute: "Marca", value: "Nike" }],
  variants: [
    { id: "v-m", sku: "SKU-M", values: [{ attribute: "Talle", value: "M" }] },
    { id: "v-l", sku: "SKU-L", values: [{ attribute: "Talle", value: "L" }] },
  ],
});

// an informed `id` is the variant that already exists: it is moved, not deleted
// and created again, so it keeps its sku and name; the stored variants left out
// of the list are removed, and an unknown id is `VARIANT_NOT_FOUND`
await edit("p-2", {
  variants: [{ id: "v-m", values: [{ attribute: "Talle", value: "XL" }] }],
});

await articles.remove("p-1");
```

The whole entry is copied before the first `await`, so a caller cannot change it
mid-flight. `undefined` means omitted and keeps the current value; `null` is not
an omission and fails with `ARTICLE_INVALID`. Names are matched after trimming and
lowercasing, with the same rule as the category, and the attribute port is read at
most once per command (`findAll()`, indexed in memory): one read resolves both the
definitions the category declares and the names of the article and variant values,
and it is skipped only when there is nothing to resolve. A missing category is
`CATEGORY_NOT_FOUND` and a missing article `ARTICLE_NOT_FOUND`; an omitted
`variants` keeps the current set, ids and skus included. Everything is resolved in
memory and the `Article` is built — the single validation — before anything is
written.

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
separately. It also receives the compatibility port, because the caller asked for
a single answer with the article and what it serves: the alternative is one read
per article, which is exactly the cost the spec avoids.

```ts
import { ArticleQueries } from "catalog";
import {
  InMemoryArticleRepository,
  InMemoryCompatibilityRepository,
} from "catalog/in-memory";

const articles = new ArticleQueries(
  new InMemoryArticleRepository(),
  new InMemoryCompatibilityRepository(),
);

const page = await articles.search({ text: "iphone", page: { limit: 10 } });
page.items; // [{ article }], ordered by name, ignoring case and accents
page.total; // every article of the same filter
page.catalogTotal; // every article of the catalog, filter aside

// with the optional request the item also carries what the article states
const withCompatibilities = await articles.search({
  text: "iphone",
  compatibilities: { values: [{ attributeId: "a-marca", value: "Samsung" }] },
});
withCompatibilities.items;
// [{ article, compatibilities: { verdict: "included" | "excluded", statements } }]
```

Without the request the item is `{ article }` and the compatibility port is not
read at all. With it, the equipment is resolved **before** any read — a repeated
attribute fails with `COMPATIBILITY_INVALID` and nothing is read — and then one
`findMatching` covers the whole page: statements are grouped by article and the
verdict is resolved per article with the same rule as the compatibility query.
Only the statements that cover the requested equipment come back, not every
statement of the article: the rest say nothing about the device the caller is
looking at. An article that states nothing about that equipment carries no
`compatibilities` field, because not stating something is not the same as stating
that it does not fit.

> The item shape is a package contract change: `items` used to be
> `readonly Article[]` and is now `readonly { article, compatibilities? }[]`.

### Tokens, cursor and counts

The text of a search is folded with `foldText` and split by spaces: the empties are
dropped, the repeats are dropped and the order is kept, up to eight tokens — the rest
is ignored. A blank text is a search without text, not an empty token.

An article enters when **any** of those tokens appears as a substring of the folded
name (`name_folded LIKE '%' || token || '%'`), so a single token behaves exactly as it
always did: a substring of the name, not anchored. With tokens the page is ordered by
`match_score DESC, name_folded COLLATE "C", id COLLATE "C"`, where `match_score` is how
many tokens appear in the name; without tokens the order is the plain
`name_folded COLLATE "C", id COLLATE "C"`. Ranking by matches is the honest cost of
this search: with a token that matches one article in ten, the database has to read
every match to order the page, and no index avoids it. The caller who asks for tokens
accepts that (S3, L8).

```ts
const first = await articles.search({ text: "dis a15", page: { limit: 20 } });
first.items; // the best matches first: "Disco A15", then "Disco A02" and "Funda A15"
first.hasMore; // true
first.nextCursor; // an opaque string; the caller never builds it

const second = await articles.search({
  text: "dis a15",
  page: { limit: 20, cursor: first.nextCursor ?? undefined },
});
second.nextCursor; // null on the last page
```

The cursor is keyset, not a displacement: the engine reads `limit + 1` rows, and the
extra one is what makes `hasMore` true and `nextCursor` the position of the last row it
delivered. `nextCursor` is `null` on the last page, so it is also the answer to "is
there more". A cursor carries `(nameFolded, id)` without tokens and
`(matchScore, nameFolded, id)` with them, so a cursor from the other kind of search — or
one that cannot be decoded — is rejected with `CURSOR_INVALID` instead of silently
skipping rows. `page.offset` is still there for the callers that use it, and it costs
O(offset) over the index; it cannot travel with a cursor, because the cursor _is_ the
position, so a non-zero offset beside it fails with `PAGE_INVALID`.

Counting is opt-in, because it is the most expensive part of a page: it is one full
pass over the relation (66–180 ms at a million articles) while the window itself uses
the index. `counts: "none"` is the default and the two keys do not travel at all; the
type declares them optional, so a caller that wants the number asks for it with
`counts: "exact"` and gets exactly the contract it had before.

```ts
const plain = await articles.search({ text: "dis" });
plain.items; // the window, unaffected
plain.total; // undefined: nobody asked to count

const counted = await articles.search({ text: "dis", counts: "exact" });
counted.total; // the pass happened, once
counted.catalogTotal;
```

Counting is cached by default. `ArticleQueries` builds an
`InMemoryArticleSearchCountCache` with `DEFAULT_COUNT_TTL_SECONDS` (30 s) when the
caller does not pass a third argument; passing `null` disables it, and passing
`{ cache, ttlSeconds }` replaces it with any other implementation of the port
(`catalog/in-memory` re-exports the same class, with an injectable clock).

```ts
import { InMemoryArticleSearchCountCache } from "catalog/in-memory";

const fresh = new ArticleQueries(articleRepository, compatibilityRepository, null);
const shared = new ArticleQueries(articleRepository, compatibilityRepository, {
  cache: new InMemoryArticleSearchCountCache(),
  ttlSeconds: 60,
});
```

The key is the token list sorted alphabetically, because the score does not depend on
the order in which the tokens arrived: `"dis a15"` and `"a15 dis"` share an entry.
**There is no invalidation on write.** A new article does not refresh the number until
the TTL expires, which is the price of counting once instead of once per page; a page
served from the cache asks the adapter for no counts at all.

## Compatibility

`CompatibilityCommands` declares and removes statements, one at a time: there is
no set to replace. The statement is built and validated before the first `await`,
then the article must exist (`ARTICLE_NOT_FOUND`) and every attribute of the target
must exist (`ATTRIBUTE_NOT_FOUND`, read once with `findAll()` and skipped when the
target is empty). The value itself is free text and is not checked against the
catalog: only the attribute is. `remove` hands the id to the adapter, which is the
authority on whether it exists, so there is no window between looking and deleting.
`removeForArticle` deletes every statement of an article, which is what a caller
does when it deletes the article.

`CompatibilityQueries.search` answers the counter question — what serves this
equipment — with the verdict already resolved.

```ts
import { CompatibilityCommands, CompatibilityQueries } from "catalog";
import {
  InMemoryArticleRepository,
  InMemoryAttributeRepository,
  InMemoryCompatibilityRepository,
} from "catalog/in-memory";

const compatibilities = new InMemoryCompatibilityRepository();
const commands = new CompatibilityCommands(
  compatibilities,
  articles,
  attributes,
);
const queries = new CompatibilityQueries(compatibilities, articles);

// a screen that fits the Samsung A02 only
await commands.declare({
  articleId: "p-1",
  effect: "include",
  target: [
    { attributeId: "a-marca", value: "Samsung" },
    { attributeId: "a-modelo", value: "A02" },
  ],
});

// a charging connector that serves everything but that pair
await commands.declare({ articleId: "p-2", effect: "include", target: [] });
await commands.declare({
  articleId: "p-2",
  effect: "exclude",
  target: [
    { attributeId: "a-marca", value: "Samsung" },
    { attributeId: "a-modelo", value: "A02" },
  ],
});

const page = await queries.search({
  values: [
    { attributeId: "a-marca", value: "Samsung" },
    { attributeId: "a-modelo", value: "A02" },
  ],
});
page.items; // [{ article, verdict: "included" | "excluded" }]
page.total; // how many articles state something about this equipment
```

The verdict goes to the statement that requires more pairs, because a longer
target is more precise; on a tie `exclude` wins, so the result does not depend on
the order the statements were declared. Values are compared folded and trimmed
(`foldText`), so casing, accents and a stray space never create an incompatibility.
An article that declared nothing does not appear: not stating something is not the
same as stating that it does not fit. `limit` defaults to 20 and is valid from 1 to
100, `offset` cannot be negative, and anything else fails with `PAGE_INVALID`. The
window is cut in the application and the order is by article id — the only stable
order that does not read every candidate; `ofArticle` returns the statements an
article declared, without a verdict.

## Errors

A rejection the engine can explain is a `DomainError` or an `ApplicationError`
subclass with a stable `code`, and the message says what is wrong in Spanish.

| Error                                 | `code`                         | Layer       |
| ------------------------------------- | ------------------------------ | ----------- |
| `InvalidAttributeError`               | `ATTRIBUTE_INVALID`            | domain      |
| `InvalidCategoryError`                | `CATEGORY_INVALID`             | domain      |
| `InvalidArticleError`                 | `ARTICLE_INVALID`              | domain      |
| `CategoryNotFoundError`               | `CATEGORY_NOT_FOUND`           | application |
| `CategoryAlreadyExistsError`          | `CATEGORY_ALREADY_EXISTS`      | application |
| `ArticleNotFoundError`                | `ARTICLE_NOT_FOUND`            | application |
| `ArticleAlreadyExistsError`           | `ARTICLE_ALREADY_EXISTS`       | application |
| `ArticleStaleError`                   | `ARTICLE_STALE`                | application |
| `AttributeNotFoundError`              | `ATTRIBUTE_NOT_FOUND`          | application |
| `VariantNotFoundError`                | `VARIANT_NOT_FOUND`            | application |
| `SkuAlreadyExistsError`               | `SKU_ALREADY_EXISTS`           | domain      |
| `InvalidPageError`                    | `PAGE_INVALID`                 | application |
| `InvalidCursorError`                  | `CURSOR_INVALID`               | application |
| `InvalidCompatibilityError`           | `COMPATIBILITY_INVALID`        | domain      |
| `CompatibilityNotFoundError`          | `COMPATIBILITY_NOT_FOUND`      | application |
| `CompatibilityAlreadyExistsError`     | `COMPATIBILITY_ALREADY_EXISTS` | application |
| `CompatibilityAttributeNotFoundError` | `ATTRIBUTE_NOT_FOUND`          | application |

A failure of the store or of the connection is a different question, so it has its
own hierarchy: `InfrastructureError`, also with a stable `code`. The PostgreSQL
adapter throws these with the original driver error as `cause`, so a caller tells
a race in the store from a defect in the engine by class and by `code` instead of
by prose. A rejected schema name is the caller's argument, not a failure of the
store, so it stays a `RangeError`. `catalog/postgres` exports the base along with
its subclasses.

| Error                            | `code`                        | Layer          |
| -------------------------------- | ----------------------------- | -------------- |
| `PostgresConstraintError`        | `POSTGRES_CONSTRAINT`         | infrastructure |
| `PostgresSchemaMismatchError`    | `POSTGRES_SCHEMA_MISMATCH`    | infrastructure |
| `PostgresStoreInconsistentError` | `POSTGRES_STORE_INCONSISTENT` | infrastructure |
| `PostgresTransactionCloseError`  | `POSTGRES_TRANSACTION_CLOSE`  | infrastructure |

The business rejections the adapter throws while translating keep their own code
—`ARTICLE_ALREADY_EXISTS`, `SKU_ALREADY_EXISTS`, `COMPATIBILITY_ALREADY_EXISTS`—
and now carry the driver error as `cause` too, so a translation never loses the
original.

The in-memory article adapter imports the two id errors from the application layer
to throw them: the owner accepted that dependency rather than moving the classes
and breaking the public hierarchy a second time (`S22`). The port documents the
rejection by `code`, because the domain cannot name an application error.

```ts
new Attribute("a-color", "  ");
// InvalidAttributeError: Atributo inválido: el nombre no puede estar vacío
```

## Scripts

- `pnpm build` — compile `src/` to `dist/` with declarations.
- `pnpm typecheck` — type-check source and tests without emitting.
- `pnpm test` — run the vitest suite.
- `pnpm test:affected` — run only the tests related to the given files.
- `pnpm format` — format the repository with prettier.
- `pnpm format:check` — verify prettier formatting.
- `pnpm audit` — audit production dependencies.

`pnpm lint` does not run yet: ESLint is not wired.

## Pending

- The in-memory adapter does not reproduce the variant-id uniqueness S9 asks of it:
  a variant id repeated across two articles is accepted in memory and rejected by
  the primary key of `article_variants` in PostgreSQL. The engine does not validate
  ids either —S9 makes that the store's rule— so nothing catches the duplicate
  before the write, and no test pins the in-memory rejection.

- Deleting an article does not clean its statements by itself: the engine has no
  unit of work across aggregates, so the caller removes them with
  `CompatibilityCommands.removeForArticle` before deleting the article. The
  compatibility query ignores a statement whose article is gone, so a crash
  between the two writes cannot invent an article, and an article deleted without
  that cleanup stays counted in `total`.

- Application commands for attributes: the attribute has a port and a domain
  entity, but no use-case layer. Category, article and compatibility have one.
- Variant decisions still open (`docs/issues/005`): the format of a generated sku,
  how many variants a simple article may hold and whether renaming an article
  renames its variants.
- Cross-aggregate referential integrity stays a database concern. A category
  receives attribute names and the application layer resolves or creates them
  with a single read, so a missing attribute is not an error there. An article
  receives attribute names as well, but it never creates them: a name the engine
  does not know is `ATTRIBUTE_NOT_FOUND`. The real integrity remains the database
  foreign key.
- Two requirements stay open in `docs/issues/`: `001` — whether the engine offers
  a rename for an attribute at all, now that a name is a label and every stored
  value is keyed by id — and `004` — a consumer finds out about a change only by
  asking again. `002` (moving an article to another category) is delivered through
  `UpdateArticleInput.categoryId`; `003` (no soft delete) is decided and
  implemented; `005` records the four variant decisions the delivery took
  provisionally.
