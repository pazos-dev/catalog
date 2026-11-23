// Llamado de la app: primera prueba de punta a punta sobre el motor instanciado.
import { CatalogEngine, InvalidProductError } from '../../index.js';

const motor = new CatalogEngine();

const marca = motor.createClassification({
  id: 'c1',
  name: 'Marca',
  options: [{ id: 'o1', name: 'La Superiora' }],
});
const corte = motor.createClassification({ id: 'c2', name: 'Corte' });

const carnes = motor.createCategory({
  id: 'cat-1',
  name: 'Carnes',
  classificationFieldIds: [marca.id, corte.id],
});

const asado = motor.createProduct({
  id: 'p-1',
  name: 'Asado',
  categoryId: carnes.id,
  values: [
    { classificationId: marca.id, optionId: 'o1' },
    { classificationId: corte.id, text: 'libre' },
  ],
});

const clasificaciones = motor.getProductClassifications(asado);

const valorMarca = asado.values.find((value) => value.classificationId === marca.id);
const valorCorte = asado.values.find((value) => value.classificationId === corte.id);
const nombreMarca = motor
  .findClassification(marca.id)
  ?.options.find((option) => option.id === valorMarca?.optionId)?.name;

console.log(`Producto: ${asado.name} | Categoría: ${motor.findCategory(carnes.id)?.name}`);
console.log(`Clasificaciones: ${clasificaciones.map((item) => item.name).join(', ')}`);
console.log(`Recuperado: ${motor.findProduct(asado.id)?.name}`);
console.log(`Marca: ${nombreMarca} | Corte: ${valorCorte?.text}`);

// Prueba negativa: la categoría no existe en el repositorio del motor.
try {
  motor.createProduct({ id: 'p-2', name: 'Milanesa', categoryId: 'cat-9' });
} catch (error) {
  if (error instanceof InvalidProductError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}
