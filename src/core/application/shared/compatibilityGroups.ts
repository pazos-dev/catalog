import type Compatibility from "../../domain/compatibility/compatibility.js";

/**
 * Agrupa los enunciados que devuelve el puerto por el artículo que los declara.
 *
 * El puerto de compatibilidad responde por equipo, no por artículo: los
 * enunciados de una página entera llegan en una sola lista y la consulta los
 * reparte entre los artículos de la ventana. Es la única regla de agrupado del
 * motor, compartida por la consulta de compatibilidad y la de artículo (S24).
 */
export const groupStatementsByArticle = (
  statements: readonly Compatibility[],
): Map<string, Compatibility[]> => {
  const grouped = new Map<string, Compatibility[]>();

  for (const statement of statements) {
    const group = grouped.get(statement.articleId);

    if (group === undefined) {
      grouped.set(statement.articleId, [statement]);
      continue;
    }

    group.push(statement);
  }

  return grouped;
};
