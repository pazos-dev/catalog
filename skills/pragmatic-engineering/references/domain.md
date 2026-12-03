# domain

Entities own behavior and invariants. Choose construction according to complexity. Expose mutable state through native getters over private `_name` fields: `readonly` is compile-time only, so it protects nothing at runtime and does not count as an invariant. Public readonly fields remain fine for plain immutable data. Value Objects must represent real concepts with meaningful equality or validation. Domain services only when behavior belongs to no entity or value object. No ORM, HTTP or framework imports. Prefer composition; justify inheritance. Avoid boilerplate base entities. Preserve monetary precision and state transitions.

Invariants belong to the entity: cohesive `<concept>Guard.ts` beside it, invoked before every mutation. Rules, layer boundaries and extraction criteria live in [guards and rules](guards-and-rules.md).
