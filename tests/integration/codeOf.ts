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

export default codeOf;
