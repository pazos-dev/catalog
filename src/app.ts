// Llamado de la app: el motor recibe la persistencia que la app elige.
import CatalogEngine from "./engine/catalogEngine.js";
import ProductClassificationValue from "./core/domain/product/productValue.js";
import { RepeatedClassificationNameError } from "./core/application/category/categoryErrors.js";
import { UnknownClassificationOptionError } from "./core/application/classification/classificationErrors.js";
import InMemoryCategoryRepository from "./infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "./infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "./infrastructure/inMemoryProductRepository.js";

const motor = new CatalogEngine({
  categoryRepository: new InMemoryCategoryRepository(),
  classificationRepository: new InMemoryClassificationRepository(),
  productRepository: new InMemoryProductRepository(),
});

// La marca describe el producto; el corte declara que crea una variante por opción.
const marca = motor.classifications.create({
  id: "c1",
  name: "Marca",
  options: [{ id: "o1", name: "La Superiora" }],
});
const corte = motor.classifications.create({
  id: "c2",
  name: "Corte",
  options: [
    { id: "o2", name: "Punta de espalda" },
    { id: "o3", name: "Tira" },
  ],
  varies: true,
});
motor.categories.create({
  id: "cat-1",
  name: "Carnes",
  classificationFieldIds: [marca.id, corte.id],
});

// El alta devuelve el producto con sus variantes ya materializadas.
const asado = motor.productCommands.create({
  id: "p-1",
  name: "Asado",
  categoryId: "cat-1",
  sku: "CAR-ASADO-01",
  values: [ProductClassificationValue.fromOption("c1", "o1")],
});

const descripcion = motor.productQueries.describe(asado.id);

console.log(`Producto: ${asado.name} | Categoría: ${asado.categoryId}`);
console.log("Registro plano:", motor.productQueries.flatten(asado.id));
console.log(
  "Variantes:",
  asado.variants.map((variante) => `${variante.id} → ${variante.sku}`),
);
console.log(
  `Atributos: ${descripcion.attributes
    .map(
      (atributo) =>
        `${atributo.classificationName}=${atributo.value ?? "sin informar"}`,
    )
    .join(", ")}`,
);

// Una clasificación que gana una opción no cambia los productos ya creados.
motor.classifications.update("c2", {
  options: [
    { id: "o2", name: "Punta de espalda" },
    { id: "o3", name: "Tira" },
    { id: "o4", name: "Lomo" },
  ],
});
console.log(
  "Antes de refrescar:",
  motor.productQueries.describe(asado.id).variants.map((v) => v.sku),
);

// El refresco agrega sólo las combinaciones que faltan: nunca borra una variante.
const refrescado = motor.productCommands.refreshVariants(asado.id);

console.log(
  "Después de refrescar:",
  refrescado.variants.map((variante) => variante.sku),
);

try {
  motor.productCommands.create({
    id: "p-2",
    name: "Milanesa",
    categoryId: "cat-1",
    sku: "CAR-MILANESA-01",
    values: [ProductClassificationValue.fromOption("c2", "o9")],
  });
} catch (error) {
  if (error instanceof UnknownClassificationOptionError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}

try {
  motor.classifications.create({ id: "c3", name: "Marca" });
  motor.categories.create({
    id: "cat-2",
    name: "Bebidas",
    classificationFieldIds: ["c1", "c3"],
  });
} catch (error) {
  if (error instanceof RepeatedClassificationNameError) {
    console.log(`Rechazado: ${error.code} - ${error.message}`);
  }
}

// Lectura paginada: una página de productos, cada uno con sus variantes adentro.
const pagina = motor.productQueries.search({
  filter: { categoryId: "cat-1", text: "asado" },
  sort: { field: "name", direction: "asc" },
  page: { offset: 0, limit: 10 },
  pruneVariants: true,
});

console.log(
  `Página: ${pagina.items.length} de ${pagina.total} productos (offset ${pagina.offset}, límite ${pagina.limit})`,
);

for (const producto of pagina.items) {
  console.log(
    `${producto.name}: ${producto.variants.map((variante) => variante.sku).join(", ")}`,
  );
}
