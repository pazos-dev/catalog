/** Nombre ya normalizado: el recortado para guardar y la clave para comparar. */
export interface NormalizedName {
  readonly value: string;
  readonly key: string;
}

/**
 * Normaliza un nombre una sola vez y deriva de ese recorte la clave.
 *
 * El índice en memoria y el nombre guardado salen del mismo recorte: no se
 * vuelve a recortar ni a pasar a minúsculas en ningún otro lado. Lo comparten
 * la capa de aplicación de categoría y la de producto.
 */
export const normalizeName = (name: string): NormalizedName => {
  const value = name.trim();

  return { value, key: value.toLowerCase() };
};
