// El caché por defecto vive en la capa de aplicación (S8): acá sólo se reexporta para
// que `catalog/in-memory` siga ofreciéndolo junto al resto de los adaptadores.
export { default } from "../core/application/article/inMemoryArticleSearchCountCache.js";
