# application

Always separate commands and queries logically, without requiring separate databases, buses or event sourcing. Group related operations in cohesive classes. Application validates boundary input; domain protects invariants. Adapt dependency injection to framework and dependency count; avoid global mutable business configuration. Return entities internally or DTOs at boundaries as appropriate. Group DTOs by responsibility. Ports only for real boundaries; no mirrored interface for each class. Mappers only when representations differ. Use transactions and Unit of Work where atomicity requires coordination; scope repositories to the transaction. Queries must not mutate business state.

Repository-dependent existence and authorization checks belong to application, never to pure domain rules; perform them and the writes within appropriate transactional/concurrency guarantees. See [guards and rules](guards-and-rules.md).
