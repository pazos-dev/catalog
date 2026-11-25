/** Llaves que el registro plano reserva para los campos fijos del producto. */
export const reservedAttributeKeys: ReadonlySet<string> = new Set([
  "id",
  "name",
  "category",
]);

/**
 * Deriva la llave de un atributo desde el nombre de su clasificación:
 * minúsculas, sin acentos y camelCase. "Marca" queda "marca", "Peso neto"
 * queda "pesoNeto" y "Tamaño" queda "tamano".
 */
export const attributeKey = (name: string): string => {
  const words = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== "");

  return words
    .map((word, index) =>
      index === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join("");
};
