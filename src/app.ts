// Llamado de la app: el motor recibe la persistencia que la app elige.
import CatalogEngine from "./engine/catalogEngine.js";
import ClassificationOption from "./core/domain/classification/classificationOption.js";
import ProductClassificationValue from "./core/domain/product/productValue.js";
import { UnknownClassificationOptionError } from "./core/application/applicationErrors.js";
import InMemoryCategoryRepository from "./infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "./infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "./infrastructure/inMemoryProductRepository.js";

const motor = new CatalogEngine({
  categoryRepository: new InMemoryCategoryRepository(),
  classificationRepository: new InMemoryClassificationRepository(),
  productRepository: new InMemoryProductRepository(),
});

const marca = motor.classifications.create("c1", "Marca", [
  new ClassificationOption("o1", "La Superiora"),
]);
motor.classifications.create("c2", "Corte");
motor.categories.create("cat-1", "Carnes", [marca.id, "c2"]);

const asado = motor.products.create("p-1", "Asado", "cat-1", [
  ProductClassificationValue.fromOption("c1", "o1"),
  ProductClassificationValue.fromText("c2", "Punta de espalda"),
]);

console.log(`Producto: ${asado.name} | Categoría: ${asado.categoryId}`);
console.log(
  `Valores: ${asado.values.map((value) => value.optionId ?? value.text).join(", ")}`,
);

try {
  motor.products.create("p-2", "Milanesa", "cat-1", [
    ProductClassificationValue.fromOption("c2", "o9"),
  ]);
} catch (error) {
  if (error instanceof UnknownClassificationOptionError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}
