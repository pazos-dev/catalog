// Decisión del dueño (S8): el adaptador en memoria implementa el puerto de la capa de
// aplicación, igual que el resto de los adaptadores in-memory.
import type ArticleSearchCountCache from "../core/application/article/articleSearchCountCache.js";
import type { ArticleSearchCounts } from "../core/application/article/articleQueries.js";

/** Una entrada guardada con el instante, en milisegundos, en que deja de valer. */
interface Entry {
  readonly value: ArticleSearchCounts;
  readonly expiresAt: number;
}

/**
 * Caché de conteos en memoria con TTL (S8).
 *
 * Pierde todo al reiniciar el proceso y no se comparte entre procesos: sirve para un
 * catálogo embebido o para probar el motor sin base de datos. El reloj se inyecta para
 * poder medir la expiración sin dormir. Un TTL de cero no llega a servir: la entrada
 * nace vencida, que es la forma de apagar la caché sin cambiar el código del llamador.
 */
export default class InMemoryArticleSearchCountCache implements ArticleSearchCountCache {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  read(key: string): ArticleSearchCounts | null {
    const entry = this.entries.get(key);

    if (entry === undefined) {
      return null;
    }

    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);

      return null;
    }

    return entry.value;
  }

  write(key: string, value: ArticleSearchCounts, ttlSeconds: number): void {
    this.entries.set(key, {
      value,
      expiresAt: this.now() + ttlSeconds * 1_000,
    });
  }
}
