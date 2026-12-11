import { randomUUID } from "node:crypto";

/** Genera el id de una entidad nueva cuando el llamador no lo informa. */
export const newId = (): string => randomUUID();
