/**
 * Agrupa las filas por clave, conservando el orden en que llegaron.
 *
 * Las listas de un agregado son varias filas con su columna de posición, y la
 * consulta ya las deja ordenadas: agrupar no puede reordenarlas. Los tres
 * adaptadores agrupan con la misma responsabilidad, así que la recorren una sola
 * vez y no con dos estilos distintos.
 */
const groupRows = <Row, Value>(
  rows: readonly Row[],
  keyOf: (row: Row) => string,
  valueOf: (row: Row) => Value,
): Map<string, Value[]> => {
  const grouped = new Map<string, Value[]>();

  for (const row of rows) {
    const key = keyOf(row);
    const values = grouped.get(key);

    if (values === undefined) {
      grouped.set(key, [valueOf(row)]);
      continue;
    }

    values.push(valueOf(row));
  }

  return grouped;
};

export default groupRows;
