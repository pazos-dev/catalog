import CategoryApplication from "../../../../src/core/application/category/categoryApplication.js";
import ClassificationApplication from "../../../../src/core/application/classification/classificationApplication.js";
import ProductCommands from "../../../../src/core/application/product/productCommands.js";
import ProductQueries from "../../../../src/core/application/product/productQueries.js";
import type { SkuPolicy } from "../../../../src/core/application/product/skuPolicy.js";
import Product from "../../../../src/core/domain/product/product.js";
import ProductClassificationValue from "../../../../src/core/domain/product/productValue.js";
import ProductVariant from "../../../../src/core/domain/product/productVariant.js";
import InMemoryCategoryRepository from "../../../../src/infrastructure/inMemoryCategoryRepository.js";
import InMemoryClassificationRepository from "../../../../src/infrastructure/inMemoryClassificationRepository.js";
import InMemoryProductRepository from "../../../../src/infrastructure/inMemoryProductRepository.js";

export const crearAplicaciones = () => {
  const classificationRepository = new InMemoryClassificationRepository();
  const categoryRepository = new InMemoryCategoryRepository();
  const productRepository = new InMemoryProductRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
    categoryRepository,
    productRepository,
  );
  const categories = new CategoryApplication(
    categoryRepository,
    classificationRepository,
    productRepository,
  );
  const commands = new ProductCommands(
    categoryRepository,
    classificationRepository,
    productRepository,
  );
  const queries = new ProductQueries(
    categoryRepository,
    classificationRepository,
    productRepository,
  );

  const marca = classifications.create({
    id: "c1",
    name: "Marca",
    options: [{ id: "o1", name: "La Superiora" }],
  });
  const corte = classifications.create({ id: "c2", name: "Corte" });
  categories.create({
    id: "cat-1",
    name: "Carnes",
    classificationFieldIds: [marca.id, corte.id],
  });

  return { categories, classifications, commands, queries, productRepository };
};

/** Producto con eje de color: variantes que cubren la misma clasificación. */
export const crearProductoConEjes = () => {
  const classificationRepository = new InMemoryClassificationRepository();
  const categoryRepository = new InMemoryCategoryRepository();
  const productRepository = new InMemoryProductRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
    categoryRepository,
    productRepository,
  );
  const categories = new CategoryApplication(
    categoryRepository,
    classificationRepository,
    productRepository,
  );
  const commands = new ProductCommands(
    categoryRepository,
    classificationRepository,
    productRepository,
  );
  const queries = new ProductQueries(
    categoryRepository,
    classificationRepository,
    productRepository,
  );

  classifications.create({
    id: "c-color",
    name: "Color",
    options: [
      { id: "o-negro", name: "Negro" },
      { id: "o-azul", name: "Azul" },
      { id: "o-blanco", name: "Blanco" },
    ],
  });
  classifications.create({ id: "c-marca", name: "Marca" });
  categories.create({
    id: "cat-cel",
    name: "Celulares",
    classificationFieldIds: ["c-color", "c-marca"],
  });

  productRepository.save(
    new Product(
      "p-1",
      "iPhone 14",
      "cat-cel",
      [ProductClassificationValue.fromText("c-marca", "Apple")],
      [
        new ProductVariant("p-1", "IPH14-NEGRO", [
          ProductClassificationValue.fromOption("c-color", "o-negro"),
        ]),
        new ProductVariant("v-2", "IPH14-AZUL", [
          ProductClassificationValue.fromOption("c-color", "o-azul"),
        ]),
      ],
    ),
  );

  return { commands, queries, productRepository };
};

/**
 * Categoría con dos clasificaciones que crean variantes —color y memoria— y una
 * que describe el producto —marca—. La cuota existe pero la categoría no la
 * declara.
 */
export const crearAplicacionesConVariantes = ({
  classificationFieldIds = ["c-color", "c-memoria", "c-marca"],
  skuPolicy,
  productRepository = new InMemoryProductRepository(),
  classificationRepository = new InMemoryClassificationRepository(),
}: {
  readonly classificationFieldIds?: readonly string[];
  readonly skuPolicy?: SkuPolicy;
  readonly productRepository?: InMemoryProductRepository;
  readonly classificationRepository?: InMemoryClassificationRepository;
} = {}) => {
  const categoryRepository = new InMemoryCategoryRepository();
  const classifications = new ClassificationApplication(
    classificationRepository,
    categoryRepository,
    productRepository,
  );
  const categories = new CategoryApplication(
    categoryRepository,
    classificationRepository,
    productRepository,
  );

  classifications.create({
    id: "c-color",
    name: "Color",
    options: [
      { id: "o-negro", name: "Negro" },
      { id: "o-blanco", name: "Blanco" },
    ],
    varies: true,
  });
  classifications.create({
    id: "c-memoria",
    name: "Memoria",
    options: [
      { id: "o-128", name: "128" },
      { id: "o-256", name: "256" },
    ],
    varies: true,
  });
  classifications.create({ id: "c-marca", name: "Marca" });
  classifications.create({ id: "c-cuota", name: "Cuota" });
  categories.create({
    id: "cat-cel",
    name: "Celulares",
    classificationFieldIds,
  });

  const commands = new ProductCommands(
    categoryRepository,
    classificationRepository,
    productRepository,
    skuPolicy,
  );

  return {
    commands,
    classifications,
    categories,
    categoryRepository,
    classificationRepository,
    productRepository,
  };
};
