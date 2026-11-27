export { default as CategoryApplication } from "./category/categoryApplication.js";
export { default as ClassificationApplication } from "./classification/classificationApplication.js";
export { default as CatalogRequirements } from "./shared/catalogRequirements.js";
export { default as ProductCommands } from "./product/productCommands.js";
export { default as ProductQueries } from "./product/productQueries.js";
export { reservedAttributeKeys } from "./shared/reservedAttributeKeys.js";
export type { CreateCategoryInput } from "./category/dto/categoryDtos.js";
export type { CreateClassificationInput } from "./classification/dto/classificationDtos.js";
export type {
  AddVariantInput,
  CreateProductInput,
  FlatProduct,
  ProductAttribute,
  ProductDescription,
  ProductVariantDescription,
  UpdateProductInput,
  UpdateVariantInput,
} from "./product/dto/productDtos.js";
export {
  default as ApplicationError,
  CategoryNotFoundError,
  ClassificationNotFoundError,
  ConcurrentProductModificationError,
  EmptyAttributeKeyError,
  ProductNotFoundError,
  ProductVariantNotFoundError,
  RepeatedClassificationNameError,
  ReservedClassificationNameError,
  UnknownClassificationOptionError,
} from "./shared/applicationErrors.js";
