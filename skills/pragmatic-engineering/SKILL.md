---
name: pragmatic-engineering
description: Implement, design, refactor and review software with pragmatic architecture, modern TypeScript, cohesive object-oriented design and explicit anti-overengineering checks.
---

# Pragmatic Engineering v3.0

1. Inspect existing conventions, contracts and reusable implementations.
2. Identify requirements, invariants and smallest complete solution.
3. Read relevant references. Justify abstractions; obtain approval for major changes and new dependencies.
4. Implement cohesive code; small related reversible improvements allowed. Preserve correctness.
5. Review diff, fix violations or request exception. Run affected tests.
6. Report changes, decisions and tests briefly.

## References

- [architecture](references/architecture.md)
- [domain](references/domain.md)
- [application](references/application.md)
- [infrastructure](references/infrastructure.md)
- [project-structure](references/project-structure.md)
- [coding-style](references/coding-style.md)
- [design-patterns](references/design-patterns.md)
- [error-handling](references/error-handling.md)
- [testing](references/testing.md)
- [anti-patterns](references/anti-patterns.md)
- [review-checklist](references/review-checklist.md)

- [guards and rules](references/guards-and-rules.md)
  Read this reference before implementing domain validations or conditional-heavy business flows. Prefer cohesive guards and named reusable rules; never extract solely to conceal if statements.
