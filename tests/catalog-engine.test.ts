import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CatalogEngine,
  Category,
  Classification,
  DomainError,
  InMemoryCategoryRepository,
  InMemoryClassificationRepository,
  InMemoryProductRepository,
  InvalidCategoryError,
  InvalidClassificationError,
  InvalidProductError,
  Product,
} from '../dist/index.js';

const crearMotorConClasificaciones = (): CatalogEngine => {
  const motor = new CatalogEngine();

  motor.createClassification({ id: 'c1', name: 'Marca' });
  motor.createClassification({ id: 'c2', name: 'Corte' });

  motor.createCategory({ id: 'cat-1', name: 'Carnes', classificationFieldIds: ['c2', 'c1'] });

  return motor;
};

describe('entidades', () => {
  it('rechaza una categoría con id vacío', () => {
    assert.throws(() => new Category({ id: '  ', name: 'Carnes' }), (error: unknown) => {
      assert.ok(error instanceof InvalidCategoryError);
      assert.ok(error instanceof DomainError);
      assert.equal(error.code, 'CATEGORY_INVALID');
      return true;
    });
  });

  it('rechaza una clasificación con nombre en blanco', () => {
    assert.throws(() => new Classification({ id: 'c1', name: '   ' }), (error: unknown) => {
      assert.ok(error instanceof InvalidClassificationError);
      assert.equal(error.code, 'CLASSIFICATION_INVALID');
      return true;
    });
  });

  it('rechaza un producto sin categoría', () => {
    assert.throws(() => new Product({ id: 'p-1', name: 'Asado', categoryId: '' }), (error: unknown) => {
      assert.ok(error instanceof InvalidProductError);
      assert.equal(error.code, 'PRODUCT_INVALID');
      return true;
    });
  });

  it('no deja mutar los ids de clasificación ni reasignar el nombre', () => {
    const categoria = new Category({ id: 'cat-1', name: 'Carnes', classificationFieldIds: ['c1'] });

    assert.throws(() => (categoria.classificationFieldIds as string[]).push('c2'), TypeError);
    assert.throws(() => {
      (categoria as { name: string }).name = 'Otra';
    }, TypeError);

    assert.deepEqual(categoria.classificationFieldIds, ['c1']);
    assert.equal(categoria.name, 'Carnes');
  });

  it('copia el arreglo de ids: mutar el dto no afecta la entidad', () => {
    const ids = ['c1'];
    const categoria = new Category({ id: 'cat-1', name: 'Carnes', classificationFieldIds: ids });

    ids.push('c2');

    assert.deepEqual(categoria.classificationFieldIds, ['c1']);
  });
});

describe('motor', () => {
  it('sin argumentos usa repositorios en memoria y guarda lo que crea', () => {
    const motor = new CatalogEngine();
    const categoria = motor.createCategory({ id: 'cat-1', name: 'Carnes' });

    assert.ok(motor.categoryRepository instanceof InMemoryCategoryRepository);
    assert.equal(motor.findCategory('cat-1'), categoria);
  });

  it('usa los repositorios que se le inyectan', () => {
    const categoryRepository = new InMemoryCategoryRepository();
    const classificationRepository = new InMemoryClassificationRepository();
    const productRepository = new InMemoryProductRepository();

    const motor = new CatalogEngine({ categoryRepository, classificationRepository, productRepository });
    const clasificacion = motor.createClassification({ id: 'c1', name: 'Marca' });
    const categoria = motor.createCategory({ id: 'cat-1', name: 'Carnes', classificationFieldIds: ['c1'] });
    const producto = motor.createProduct({ id: 'p-1', name: 'Asado', categoryId: 'cat-1' });

    assert.equal(motor.categoryRepository, categoryRepository);
    assert.equal(categoryRepository.findById('cat-1'), categoria);
    assert.equal(classificationRepository.findById('c1'), clasificacion);
    assert.equal(productRepository.findById('p-1'), producto);
  });

  it('dos motores no comparten estado', () => {
    const uno = new CatalogEngine();
    const otro = new CatalogEngine();

    uno.createCategory({ id: 'cat-1', name: 'Carnes' });

    assert.equal(otro.findCategory('cat-1'), null);
    assert.throws(
      () => otro.createProduct({ id: 'p-1', name: 'Asado', categoryId: 'cat-1' }),
      InvalidProductError,
    );
  });

  it('devuelve null al buscar algo que no existe', () => {
    const motor = new CatalogEngine();

    assert.equal(motor.findCategory('nada'), null);
    assert.equal(motor.findClassification('nada'), null);
    assert.equal(motor.findProduct('nada'), null);
  });
});

describe('producto', () => {
  it('rechaza crearse con una categoría inexistente y nombra el id', () => {
    const motor = new CatalogEngine();

    assert.throws(() => motor.createProduct({ id: 'p-1', name: 'Asado', categoryId: 'cat-9' }), (error: unknown) => {
      assert.ok(error instanceof InvalidProductError);
      assert.equal(error.code, 'PRODUCT_INVALID');
      assert.match(error.message, /cat-9/);
      return true;
    });
    assert.equal(motor.findProduct('p-1'), null);
  });

  it('arma las clasificaciones desde su categoría, en el orden de la categoría', () => {
    const motor = crearMotorConClasificaciones();
    const producto = motor.createProduct({ id: 'p-1', name: 'Asado', categoryId: 'cat-1' });

    const clasificaciones = motor.getProductClassifications(producto);

    assert.deepEqual(clasificaciones.map((item) => item.id), ['c2', 'c1']);
  });

  it('falla si la categoría declara una clasificación que no existe', () => {
    const motor = new CatalogEngine();
    motor.createCategory({ id: 'cat-1', name: 'Carnes', classificationFieldIds: ['fantasma'] });
    const producto = motor.createProduct({ id: 'p-1', name: 'Asado', categoryId: 'cat-1' });

    assert.throws(() => motor.getProductClassifications(producto), (error: unknown) => {
      assert.ok(error instanceof InvalidProductError);
      assert.match(error.message, /fantasma/);
      return true;
    });
  });

  it('devuelve lista vacía si la categoría no declara clasificaciones', () => {
    const motor = new CatalogEngine();
    motor.createCategory({ id: 'cat-1', name: 'Otros' });
    const producto = motor.createProduct({ id: 'p-1', name: 'Varios', categoryId: 'cat-1' });

    assert.deepEqual(motor.getProductClassifications(producto), []);
  });
});
