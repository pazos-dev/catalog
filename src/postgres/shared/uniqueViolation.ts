/**
 * La restricción única que rechazó una escritura, o `null` si el error es otro.
 *
 * PostgreSQL no distingue el motivo en el mensaje: lo dice en `code` y
 * `constraint`, que es lo que se mira. La traducción a un error del catálogo la
 * hace cada adaptador, porque sólo él sabe qué restricción es cuál.
 */
const uniqueViolation = (error: unknown): { constraint: string } | null => {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const candidate = error as { code?: unknown; constraint?: unknown };

  if (candidate.code !== "23505" || typeof candidate.constraint !== "string") {
    return null;
  }

  return { constraint: candidate.constraint };
};

export default uniqueViolation;
