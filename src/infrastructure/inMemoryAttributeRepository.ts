import type Attribute from "../core/domain/attribute/attribute.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";

/** Guarda los atributos en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryAttributeRepository implements AttributeRepository {
  private readonly stored = new Map<string, Attribute>();

  findById(id: string): Attribute | null {
    return this.stored.get(id) ?? null;
  }

  findAll(): readonly Attribute[] {
    return [...this.stored.values()];
  }

  save(attribute: Attribute): void {
    this.stored.set(attribute.id, attribute);
  }

  remove(id: string): void {
    this.stored.delete(id);
  }
}
