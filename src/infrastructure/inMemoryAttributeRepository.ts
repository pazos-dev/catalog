import type Attribute from "../core/domain/attribute/attribute.js";
import type AttributeRepository from "../core/domain/attribute/attributeRepository.js";

/** Guarda los atributos en memoria: sirve para probar el motor sin base de datos. */
export default class InMemoryAttributeRepository implements AttributeRepository {
  private readonly stored = new Map<string, Attribute>();

  async findById(id: string): Promise<Attribute | null> {
    return this.stored.get(id) ?? null;
  }

  async findAll(): Promise<readonly Attribute[]> {
    return [...this.stored.values()];
  }

  async save(attribute: Attribute): Promise<void> {
    this.stored.set(attribute.id, attribute);
  }

  async remove(id: string): Promise<void> {
    this.stored.delete(id);
  }
}
