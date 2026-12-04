import { describe, expect, it } from "vitest";

import Category from "../../../../src/core/domain/category/category.js";
import Attribute from "../../../../src/core/domain/attribute/attribute.js";
import Article from "../../../../src/core/domain/article/article.js";
import type { ArticleAttributeValue } from "../../../../src/core/domain/article/article.js";
import type { ArticleVariantData } from "../../../../src/core/domain/article/articleVariant.js";
import { InvalidArticleError } from "../../../../src/core/domain/article/articleErrors.js";

/** La categoría de prueba: `Celulares` declara marca y color, en ese orden. */
const categoria = (attributeIds: readonly string[] = ["a-marca", "a-color"]) =>
  new Category("cat-cel", "Celulares", attributeIds);

/** Los atributos que declara `categoria()`, en su orden: acá ninguno crea variante. */
const atributosFijos = () => [
  new Attribute("a-marca", "Marca"),
  new Attribute("a-color", "Color"),
];

/** Los mismos atributos, pero `Color` abre una variante por valor. */
const atributosConVariantes = () => [
  new Attribute("a-marca", "Marca"),
  new Attribute("a-color", "Color", true),
];

/** La variante base que el motor arma para un artículo sin ejes. */
const varianteBase = (name = "iPhone 14"): readonly ArticleVariantData[] => [
  { id: "v-1", name, sku: "SKU-1", attributes: [] },
];

/** Los valores de un artículo simple de `categoria()`: mutables para probar la copia. */
const valoresFijos = (): { attributeId: string; value: string }[] => [
  { attributeId: "a-marca", value: "Apple" },
  { attributeId: "a-color", value: "Negro" },
];

/** Un artículo válido de `categoria()`, con la variante base del motor. */
const simple = (
  id = "p-1",
  name = "iPhone 14",
  values: readonly ArticleAttributeValue[] = valoresFijos(),
) =>
  new Article({
    id: id,
    name: name,
    category: categoria(),
    attributes: atributosFijos(),
    values: values,
    variants: varianteBase(name),
  });

describe("Article", () => {
  it("expone los datos recibidos", () => {
    const article = simple();

    expect(article.id).toBe("p-1");
    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe("cat-cel");
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("ordena los atributos como los declara la categoría", () => {
    const article = simple("p-1", "iPhone 14", [
      { attributeId: "a-color", value: "Negro" },
      { attributeId: "a-marca", value: "Apple" },
    ]);

    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("arranca sin atributos cuando la categoría no declara ninguno", () => {
    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoria([]),
      attributes: [],
      values: [],
      variants: varianteBase(),
    });

    expect(article.attributes).toEqual([]);
    expect(article.categoryId).toBe("cat-cel");
  });

  it("deduce el tipo simple cuando ningún atributo crea variantes", () => {
    const article = simple();

    expect(article.type).toBe("simple");
  });

  it("deduce el tipo variable cuando la categoría declara un atributo que crea variantes", () => {
    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoria(),
      attributes: atributosConVariantes(),
      values: [{ attributeId: "a-marca", value: "Apple" }],
      variants: [
        {
          id: "v-1",
          name: "iPhone 14 Negro",
          sku: "SKU-1",
          attributes: [{ attributeId: "a-color", value: "Negro" }],
        },
      ],
    });

    expect(article.type).toBe("variable");
  });

  it("no deja informar ni cambiar el tipo", () => {
    const article = simple();

    expect(Reflect.set(article, "type", "variable")).toBe(false);
    expect(article.type).toBe("simple");
  });

  it("rechaza un id en blanco", () => {
    expect(() => simple("   ")).toThrow(InvalidArticleError);
    expect(() => simple("")).toThrow("el id no puede estar vacío");
  });

  it("rechaza un nombre en blanco", () => {
    expect(() => simple("p-1", "  ")).toThrow(InvalidArticleError);
    expect(() => simple("p-1", "  ")).toThrow("el nombre no puede estar vacío");
  });

  it("rechaza un id nulo en vez de reventar", () => {
    // Un llamador sin tipos puede mandar `null`: el guard lo mira en runtime.
    expect(() => simple(null as unknown as string)).toThrow(
      InvalidArticleError,
    );
    expect(() => simple(null as unknown as string)).toThrow(
      expect.objectContaining({ code: "ARTICLE_INVALID" }),
    );
  });

  it("rechaza un nombre nulo en vez de reventar", () => {
    expect(() => simple("p-1", null as unknown as string)).toThrow(
      InvalidArticleError,
    );
    expect(() => simple("p-1", null as unknown as string)).toThrow(
      expect.objectContaining({ code: "ARTICLE_INVALID" }),
    );
  });

  it("rechaza un id de atributo en blanco", () => {
    expect(() =>
      simple("p-1", "iPhone 14", [{ attributeId: " ", value: "Apple" }]),
    ).toThrow("el id del atributo no puede estar vacío");
  });

  it("rechaza un valor de atributo en blanco", () => {
    expect(() =>
      simple("p-1", "iPhone 14", [
        { attributeId: "a-marca", value: "  " },
        { attributeId: "a-color", value: "Negro" },
      ]),
    ).toThrow("el valor del atributo no puede estar vacío");
  });

  it("rechaza un atributo que la categoría no declara", () => {
    const valores = [
      ...valoresFijos(),
      { attributeId: "a-peso", value: "200 g" },
    ];

    expect(() => simple("p-1", "iPhone 14", valores)).toThrow(
      InvalidArticleError,
    );
    expect(() => simple("p-1", "iPhone 14", valores)).toThrow(
      "el atributo a-peso no lo declara la categoría cat-cel",
    );
  });

  it("rechaza un atributo declarado sin valor", () => {
    const valores = [{ attributeId: "a-marca", value: "Apple" }];

    expect(() => simple("p-1", "iPhone 14", valores)).toThrow(
      InvalidArticleError,
    );
    expect(() => simple("p-1", "iPhone 14", valores)).toThrow(
      /^Artículo inválido: falta el valor del atributo a-color$/,
    );
  });

  it("rechaza un atributo repetido en la entrada", () => {
    expect(() =>
      simple("p-1", "iPhone 14", [
        { attributeId: "a-marca", value: "Apple" },
        { attributeId: "a-marca", value: "Samsung" },
        { attributeId: "a-color", value: "Negro" },
      ]),
    ).toThrow("el atributo a-marca está repetido");
  });

  it("no comparte el arreglo de valores con quien lo construye", () => {
    const valores = valoresFijos();

    const article = simple("p-1", "iPhone 14", valores);
    valores.push({ attributeId: "a-marca", value: "Samsung" });
    valores[0]!.value = "Samsung";

    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no deja mutar los atributos que expone", () => {
    const article = simple();

    expect(() => {
      (article.attributes as { attributeId: string; value: string }[]).push({
        attributeId: "a-marca",
        value: "Samsung",
      });
    }).toThrow(TypeError);
    expect(Reflect.set(article.attributes[0]!, "value", "Samsung")).toBe(false);
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no deja cambiar el id, el nombre, la categoría ni los atributos", () => {
    const article = simple();

    expect(Reflect.set(article, "id", "p-9")).toBe(false);
    expect(Reflect.set(article, "name", "Otro")).toBe(false);
    expect(Reflect.set(article, "categoryId", "cat-otra")).toBe(false);
    expect(Reflect.set(article, "attributes", [])).toBe(false);

    expect(article.id).toBe("p-1");
    expect(article.name).toBe("iPhone 14");
    expect(article.categoryId).toBe("cat-cel");
    expect(article.attributes).toEqual(valoresFijos());
  });

  it("publica un código de error estable", () => {
    expect(() => simple("")).toThrow(
      expect.objectContaining({ code: "ARTICLE_INVALID" }),
    );
    expect(() =>
      simple("p-1", "iPhone 14", [
        { attributeId: "a-marca", value: "Apple" },
        { attributeId: "a-marca", value: "Samsung" },
        { attributeId: "a-color", value: "Negro" },
      ]),
    ).toThrow(expect.objectContaining({ code: "ARTICLE_INVALID" }));
  });
});

/** Una categoría con dos ejes de variante: `Color` y `Talle` la abren. */
const categoriaConEjes = () =>
  new Category("cat-cel", "Celulares", ["a-marca", "a-color", "a-talle"]);

/** Los atributos de `categoriaConEjes()`, en su orden. */
const atributosConEjes = () => [
  new Attribute("a-marca", "Marca"),
  new Attribute("a-color", "Color", true),
  new Attribute("a-talle", "Talle", true),
];

describe("Article con variantes", () => {
  it("guarda la variante con su id, su nombre, su sku y sus atributos", () => {
    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoria(),
      attributes: atributosConVariantes(),
      values: [{ attributeId: "a-marca", value: "Apple" }],
      variants: [
        {
          id: "v-negro",
          name: "iPhone 14 Negro",
          sku: "SKU-NEGRO",
          attributes: [{ attributeId: "a-color", value: "Negro" }],
        },
      ],
    });

    expect(article.variants).toHaveLength(1);
    expect(article.variants[0]!.id).toBe("v-negro");
    expect(article.variants[0]!.name).toBe("iPhone 14 Negro");
    expect(article.variants[0]!.sku).toBe("SKU-NEGRO");
    expect(article.variants[0]!.attributes).toEqual([
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("reparte los valores por createsVariant y ordena cada parte como la categoría", () => {
    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoriaConEjes(),
      attributes: atributosConEjes(),
      values: [{ attributeId: "a-marca", value: "Apple" }],
      variants: [
        {
          id: "v-1",
          name: "iPhone 14 Negro M",
          sku: "SKU-1",
          // Al revés que la categoría: el dominio los ordena igual.
          attributes: [
            { attributeId: "a-talle", value: "M" },
            { attributeId: "a-color", value: "Negro" },
          ],
        },
      ],
    });

    // El artículo se queda solo con los atributos que no crean variante.
    expect(article.attributes).toEqual([
      { attributeId: "a-marca", value: "Apple" },
    ]);
    // La variante solo con los que sí, uno por atributo y en el orden de la categoría.
    expect(article.variants[0]!.attributes).toEqual([
      { attributeId: "a-color", value: "Negro" },
      { attributeId: "a-talle", value: "M" },
    ]);
  });

  it("no tiene sku propio: el identificador comercial vive en la variante", () => {
    const article = simple("p-1", "iPhone 14");

    expect("sku" in article).toBe(false);
    expect(article.variants[0]!.sku).toBe("SKU-1");
  });

  it("no comparte el arreglo de variantes ni el de sus atributos", () => {
    const variantes: ArticleVariantData[] = [
      {
        id: "v-1",
        name: "iPhone 14",
        sku: "SKU-1",
        attributes: [{ attributeId: "a-color", value: "Negro" }],
      },
    ];

    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoria(),
      attributes: atributosConVariantes(),
      values: [{ attributeId: "a-marca", value: "Apple" }],
      variants: variantes,
    });
    variantes.push({ id: "v-2", name: "Otro", sku: "SKU-2", attributes: [] });
    (
      variantes[0]!.attributes as { attributeId: string; value: string }[]
    )[0]!.value = "Blanco";

    expect(article.variants).toHaveLength(1);
    expect(article.variants[0]!.attributes).toEqual([
      { attributeId: "a-color", value: "Negro" },
    ]);
  });

  it("no deja mutar las variantes que expone", () => {
    const article = new Article({
      id: "p-1",
      name: "iPhone 14",
      category: categoria(),
      attributes: atributosConVariantes(),
      values: [{ attributeId: "a-marca", value: "Apple" }],
      variants: [
        {
          id: "v-1",
          name: "iPhone 14 Negro",
          sku: "SKU-1",
          attributes: [{ attributeId: "a-color", value: "Negro" }],
        },
      ],
    });

    expect(() => {
      (article.variants as unknown as ArticleVariantData[]).push({
        id: "v-2",
        name: "Otro",
        sku: "SKU-2",
        attributes: [],
      });
    }).toThrow(TypeError);
    expect(Reflect.set(article.variants[0]!, "sku", "SKU-9")).toBe(false);
    expect(Reflect.set(article, "variants", [])).toBe(false);
    expect(article.variants[0]!.sku).toBe("SKU-1");
  });

  it("rechaza un valor de atributo que crea variante entre los valores del artículo", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: valoresFijos(),
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: [{ attributeId: "a-color", value: "Negro" }],
            },
          ],
        }),
    ).toThrow("el atributo a-color crea variantes: su valor va en la variante");
  });

  it("rechaza un valor de atributo fijo dentro de una variante", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: [
                { attributeId: "a-color", value: "Negro" },
                { attributeId: "a-marca", value: "Apple" },
              ],
            },
          ],
        }),
    ).toThrow(
      "el atributo a-marca no crea variantes: su valor va en el artículo",
    );
  });

  it("rechaza un atributo que la categoría no declara dentro de una variante", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: [
                { attributeId: "a-color", value: "Negro" },
                { attributeId: "a-peso", value: "200 g" },
              ],
            },
          ],
        }),
    ).toThrow("el atributo a-peso no lo declara la categoría cat-cel");
  });

  it("rechaza el valor de un eje repetido dentro de la misma variante", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: [
                { attributeId: "a-color", value: "Negro" },
                { attributeId: "a-color", value: "Blanco" },
              ],
            },
          ],
        }),
    ).toThrow("el atributo a-color está repetido");
  });

  it("rechaza una variante sin el valor de un eje", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoriaConEjes(),
          attributes: atributosConEjes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: [{ attributeId: "a-color", value: "Negro" }],
            },
          ],
        }),
    ).toThrow("falta el valor del atributo a-talle de la variante SKU-1");
  });

  it("rechaza una lista de variantes que no es una lista", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: null as unknown as readonly ArticleVariantData[],
        }),
    ).toThrow("las variantes deben ser una lista");
  });

  it("rechaza una lista de valores que no es una lista, sin nombrar la parte", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosFijos(),
          values: null as unknown as readonly ArticleAttributeValue[],
          variants: varianteBase(),
        }),
    ).toThrow("Artículo inválido: los valores deben ser una lista");
  });

  it("tampoco nombra la parte cuando los valores son de una variante", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "SKU-1",
              attributes: null as unknown as readonly ArticleAttributeValue[],
            },
          ],
        }),
    ).toThrow("Artículo inválido: los valores deben ser una lista");
  });
});

describe("Sku de la variante", () => {
  it("rechaza un sku en blanco", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: "  ",
              attributes: [{ attributeId: "a-color", value: "Negro" }],
            },
          ],
        }),
    ).toThrow("el sku de la variante no puede estar vacío");
  });

  it("rechaza un sku nulo en vez de reventar", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosConVariantes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro",
              sku: null as unknown as string,
              attributes: [{ attributeId: "a-color", value: "Negro" }],
            },
          ],
        }),
    ).toThrow(expect.objectContaining({ code: "ARTICLE_INVALID" }));
  });

  it("rechaza el mismo sku en dos variantes del mismo artículo", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoriaConEjes(),
          attributes: atributosConEjes(),
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: [
            {
              id: "v-1",
              name: "iPhone 14 Negro M",
              sku: "SKU-1",
              attributes: [
                { attributeId: "a-color", value: "Negro" },
                { attributeId: "a-talle", value: "M" },
              ],
            },
            {
              id: "v-2",
              name: "iPhone 14 Negro L",
              sku: "SKU-1",
              attributes: [
                { attributeId: "a-color", value: "Negro" },
                { attributeId: "a-talle", value: "L" },
              ],
            },
          ],
        }),
    ).toThrow("el sku SKU-1 está repetido en el artículo");
  });
});

describe("Article con definiciones de atributo ajenas", () => {
  it("rechaza una lista que no es la que la categoría declara", () => {
    // El motor resuelve las definiciones desde la categoría: si no coinciden, el
    // reparto por variante no significaría nada.
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: [new Attribute("a-marca", "Marca")],
          values: [{ attributeId: "a-marca", value: "Apple" }],
          variants: varianteBase(),
        }),
    ).toThrow(
      "la categoría cat-cel declara 2 atributos y el artículo recibió 1",
    );
  });

  it("rechaza definiciones en otro orden que el de la categoría", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: [
            new Attribute("a-color", "Color"),
            new Attribute("a-marca", "Marca"),
          ],
          values: valoresFijos(),
          variants: varianteBase(),
        }),
    ).toThrow(
      "se esperaba el atributo a-marca en la posición 0 de la categoría cat-cel",
    );
  });
});

describe("Article sin variantes", () => {
  it("rechaza una lista vacía: el artículo siempre tiene al menos una", () => {
    expect(
      () =>
        new Article({
          id: "p-1",
          name: "iPhone 14",
          category: categoria(),
          attributes: atributosFijos(),
          values: valoresFijos(),
          variants: [],
        }),
    ).toThrow("el artículo necesita al menos una variante");
  });
});
