// Llamado de la app: primera prueba de punta a punta sobre los casos de uso.
import {
  CreateCategoryUseCase,
  CreateClassificationUseCase,
  CreateProductUseCase,
  GetProductClassificationsUseCase,
  InMemoryCategoryRepository,
  InvalidProductError,
} from '../../index.js';

const categorias = new InMemoryCategoryRepository();

const crearClasificacion = new CreateClassificationUseCase();
const crearCategoria = new CreateCategoryUseCase(categorias);
const crearProducto = new CreateProductUseCase(categorias);
const obtenerClasificaciones = new GetProductClassificationsUseCase(categorias);

const marca = crearClasificacion.execute({ id: 'c1', name: 'Marca' });
const corte = crearClasificacion.execute({ id: 'c2', name: 'Corte' });

const carnes = crearCategoria.execute({
  id: 'cat-1',
  name: 'Carnes',
  classificationFieldIds: [marca.id, corte.id],
});

const asado = crearProducto.execute({ id: 'p-1', name: 'Asado', categoryId: carnes.id });

const clasificaciones = obtenerClasificaciones.execute(asado, [marca, corte]);

console.log(`Producto: ${asado.name} | Categoría: ${carnes.name}`);
console.log(`Clasificaciones: ${clasificaciones.map((item) => item.name).join(', ')}`);

// Prueba negativa: la categoría no existe en el repositorio.
try {
  crearProducto.execute({ id: 'p-2', name: 'Milanesa', categoryId: 'cat-9' });
} catch (error) {
  if (error instanceof InvalidProductError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}
