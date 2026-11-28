import { randomUUID } from "node:crypto";

/** Id nuevo para una entidad que el llamador no identificó. */
export const newId = (): string => randomUUID();
