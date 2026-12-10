/**
 * Indica si una escritura la rechazó una clave foránea (S13).
 *
 * PostgreSQL no dice cuál referencia se rompió en el mensaje: lo dice en `code`.
 * La traducción a un error técnico legible la hace cada adaptador, porque sólo él
 * sabe, por la operación que estaba corriendo, qué referencia es cuál: guardar una
 * categoría rompe la del atributo que declara, quitarla rompe la del artículo que
 * la usa.
 */
const foreignKeyViolation = (error: unknown): boolean => {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  return (error as { code?: unknown }).code === "23503";
};

export default foreignKeyViolation;
