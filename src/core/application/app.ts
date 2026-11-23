// Llamado de la app: primera prueba de punta a punta sobre el motor instanciado.
import { CatalogEngine, InvalidProductError } from '../../index.js';

const motor = new CatalogEngine();

const marca = motor.createClassification({ id: 'c1', name: 'Marca' });
const corte = motor.createClassification({ id: 'c2', name: 'Corte' });

const carnes = motor.createCategory({
  id: 'cat-1',
  name: 'Carnes',
  classificationFieldIds: [marca.id, corte.id],
});

const asado = motor.createProduct({ id: 'p-1', name: 'Asado', categoryId: carnes.id });

const clasificaciones = motor.getProductClassifications(asado);

console.log(`Producto: ${asado.name} | Categoría: ${motor.findCategory(carnes.id)?.name}`);
console.log(`Clasificaciones: ${clasificaciones.map((item) => item.name).join(', ')}`);
console.log(`Recuperado: ${motor.findProduct(asado.id)?.name}`);

// Prueba negativa: la categoría no existe en el repositorio del motor.
try {
  motor.createProduct({ id: 'p-2', name: 'Milanesa', categoryId: 'cat-9' });
} catch (error) {
  if (error instanceof InvalidProductError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}
