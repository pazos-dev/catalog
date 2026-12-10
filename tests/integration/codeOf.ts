/**
 * El código con el que una promesa rechaza, para juzgar por `code` y no por tipo.
 *
 * Los puertos nombran sus rechazos por `code`, así que la prueba mira lo mismo que
 * el motor. Vive acá y no en cada archivo porque es la misma comprobación en las
 * suites de integración: `SIN_CODIGO` distingue un error sin `code` de otro que sí
 * lo trae, y `SIN_RECHAZO` una promesa que cumplió cuando debía rechazar.
 */
const codeOf = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code ?? "SIN_CODIGO";
  }

  return "SIN_RECHAZO";
};

/** El error con el que rechazó, o `null` si cumplió: la clase se juzga sobre él. */
export const rejectionOf = async (
  promise: Promise<unknown>,
): Promise<unknown> => {
  try {
    await promise;
  } catch (error) {
    return error;
  }

  return null;
};

/**
 * El `code` de PostgreSQL que quedó como causa del error traducido.
 *
 * Es la prueba de que la traducción no perdió el error original del driver (S18).
 */
export const causeCodeOf = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const cause = (error as { cause?: unknown }).cause;

  if (typeof cause !== "object" || cause === null) {
    return undefined;
  }

  const code = (cause as { code?: unknown }).code;

  return typeof code === "string" ? code : undefined;
};

export default codeOf;
