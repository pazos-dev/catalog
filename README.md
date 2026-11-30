# catalog

Reusable catalog engine.

Pure TypeScript, ESM, strict. No runtime dependencies.

The engine owns the catalog only: price and stock belong to inventory, so a
variant exposes its `sku` and nothing else. Persistence is not part of the
engine; it is injected through three ports — `CategoryRepository`,
`ClassificationRepository` and `ProductRepository`.

## Model

- `Category` declares which classifications describe its products.
- `Classification` declares its options; a value is either an option or free text.
  A classification with `varies: true` creates the product's variants from its
  options.
- `Product` belongs to a category, carries the values that describe it and at
  least one `ProductVariant` with a `sku` and the option values it carries.

## Reading

```ts
const page = engine.productQueries.search({
  filter: {
    categoryId: "cat-cel",
    text: "iphone",
    attributes: [{ classificationId: "c-marca", text: "Apple" }],
    axisValues: [
      { classificationId: "c-color", optionIds: ["o-negro", "o-azul"] },
    ],
  },
  sort: { field: "name", direction: "asc" },
  page: { offset: 0, limit: 20 },
  pruneVariants: true,
});
```

`search` returns one page of products, each with its variants inside, plus the
`total` of the same filter:

- filters combine with AND across classifications and with OR between the
  options of one classification;
- `text` matches the product name or any variant `sku`, ignoring case and accents;
- `attributes` filters the values that describe the product and `axisValues`
  filters axis values: a product enters when some variant matches every axis
  filter;
- order is `name`, `id`, `createdAt` or `updatedAt`, always tie-broken by `id` so
  pages stay stable;
  `limit` is 20 by default and never above 100;
- every product carries `createdAt` and `updatedAt` in ISO-8601; an update keeps
  the creation instant and moves the modification one;
- `pruneVariants` keeps only the variants that match the axis filters, and keeps
  them all when there are no axis filters. `describe(id)` always returns the
  whole product.

`describe`, `flatten`, `flattenVariant` and `missingCombinations` read one
product by id. `countByCategory()` reports how many products each category has,
and `missingVariantCount()` counts the grid combinations still missing across the
whole catalog, walking it page by page instead of loading it at once. A hole is
measured against the options the product already uses: an option that no variant
carries is not a hole until some variant carries another option of that axis.

Categories and classifications are listed with `categories.search({ text, page })`
and `classifications.search({ text, page })`, and the options of one
classification with `classifications.options(id, { text, page })`. All three
return `{ items, total, offset, limit }`, order by name ignoring case and
accents, and share the same window: `limit` 20 by default, never above 100.
They read what the repositories already return, so they add no port method.

## Writing

A classification declares `varies: true` when its options create the product's
variants; it needs at least one option to do so. `productCommands.create` returns
the product with its `variants` already materialized: the cartesian product of
the classifications that vary, in the order the category declares them, or a
single variant carrying the seed sku when none varies.

```ts
const color = engine.classifications.create({
  id: "c-color",
  name: "Color",
  options: [
    { id: "o-negro", name: "Negro" },
    { id: "o-azul", name: "Azul" },
  ],
  varies: true,
});
engine.classifications.create({ id: "c-marca", name: "Marca" });
engine.categories.create({
  id: "cat-cel",
  name: "Celulares",
  classificationFieldIds: [color.id, "c-marca"],
});

const product = engine.productCommands.create({
  id: "p-iphone",
  name: "iPhone 14",
  categoryId: "cat-cel",
  sku: "IPH14",
  values: [ProductClassificationValue.fromText("c-marca", "Apple")],
});

product.variants.map((variant) => variant.sku);
// ["IPH14-NEGRO", "IPH14-AZUL"]
```

The engine composes every variant id and sku; the caller only informs the seed
sku, or lets the sku policy compose it. A variant id is
`<productId>:<optionId>+...` and its sku is the seed followed by the key of each
option name, joined with `-`. A classification that describes the product cannot
also create variants.

`refreshVariants` re-materializes the cartesian product from the category as it is
now and adds only the combinations that no variant covers yet — it never removes
one. Use it after a classification gains an option:

```ts
engine.classifications.update("c-color", {
  options: [...color.options, { id: "o-verde", name: "Verde" }],
});
engine.productCommands.refreshVariants("p-iphone");
```

`productCommands` also updates products and their variants, and removes them.
Every write re-runs the invariants and writes with `saveIfUnchanged` /
`removeIfUnchanged`, so a concurrent write fails with
`PRODUCT_CONCURRENT_MODIFICATION` instead of losing data. `categories` and
`classifications` expose their own commands and reads.

## Scripts

- `pnpm build` — compile `src/` to `dist/` with declarations.
- `pnpm typecheck` — type-check source and tests without emitting.
- `pnpm test` — run the vitest suite.
- `pnpm format:check` — verify prettier formatting.
- `pnpm demo` — compile and run `src/app.ts`.
