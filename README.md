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
- `Product` belongs to a category, carries the values that describe it and at
  least one `ProductVariant` with a `sku` and the values of its axes.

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

`productCommands` creates a product with its base variant in one call, adds and
updates variants, updates and removes products. Every write re-runs the
invariants and writes with `saveIfUnchanged` / `removeIfUnchanged`, so a
concurrent write fails with `PRODUCT_CONCURRENT_MODIFICATION` instead of losing
data. `categories` and `classifications` expose their own commands and reads.

`generateVariants` replaces the base variant with the cartesian grid of the axes.
`expandGrid` extends one axis the product already uses — adding a new option to a
classification, for example — and creates only the combinations that are still
missing, deriving each id and sku exactly as `generateVariants` does:

```ts
engine.productCommands.expandGrid(productId, {
  classificationId: "c-color",
  optionIds: ["o-verde"],
});
```

The grid grows by option, never by axis: `PRODUCT_GRID_AXIS_NOT_USED` refuses an
axis that no variant covers, because every variant of a product must cover the
same axes.

## Scripts

- `pnpm build` — compile `src/` to `dist/` with declarations.
- `pnpm typecheck` — type-check source and tests without emitting.
- `pnpm test` — run the vitest suite.
- `pnpm format:check` — verify prettier formatting.
- `pnpm demo` — compile and run `src/app.ts`.
