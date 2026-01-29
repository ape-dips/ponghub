import "server-only";

import type { AchievementDefinition, KvStorage } from "@/lib/server/storage";

export class AchievementsService {
  private _definitions: Record<string, AchievementDefinition>;

  private constructor(private storage: KvStorage, definitions: Record<string, AchievementDefinition>) {
    this._definitions = definitions;
  }

  static async create(storage: KvStorage): Promise<AchievementsService> {
    const entries = await storage.loadAchievements();
    const definitions: Record<string, AchievementDefinition> = {};

    for (const entry of entries) {
      if (!entry || typeof entry !== "object") {
        continue;
      }

      const rawIdentifier = (entry as AchievementDefinition).id;
      if (typeof rawIdentifier !== "string") {
        continue;
      }

      const identifier = rawIdentifier.trim();
      if (!identifier) {
        continue;
      }

      const definition: AchievementDefinition = { id: identifier };
      for (const [key, value] of Object.entries(entry)) {
        if (key === "id") {
          continue;
        }
        (definition as Record<string, unknown>)[key] = value;
      }

      definitions[identifier] = definition;
    }

    return new AchievementsService(storage, definitions);
  }

  get definitions(): Record<string, AchievementDefinition> {
    return this._definitions;
  }

  get identifiers(): Set<string> {
    return new Set(Object.keys(this._definitions));
  }

  listAchievements(): AchievementDefinition[] {
    return Object.values(this._definitions).sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""));
  }

  sanitizeIds(rawValue: unknown, validIds?: Set<string>): string[] {
    const allowed = validIds ?? this.identifiers;

    if (!Array.isArray(rawValue)) {
      return [];
    }

    const sanitized: string[] = [];
    const seen = new Set<string>();

    for (const item of rawValue) {
      let identifier: string | null = null;
      if (typeof item === "string") {
        identifier = item.trim();
      } else if (typeof item === "number" && Number.isFinite(item)) {
        identifier = String(Math.trunc(item));
      }

      if (!identifier || seen.has(identifier)) {
        continue;
      }
      if (!allowed.has(identifier)) {
        continue;
      }

      sanitized.push(identifier);
      seen.add(identifier);
    }

    return sanitized;
  }
}
