import "server-only";

import type { KvStorage } from "@/lib/server/storage";
import type { MmrConfig, Season } from "@/lib/types";

const DEFAULT_MMR_CONFIG: MmrConfig = {
  initialRating: 400,
  baseCoefficient: 32,
  minMargin: 2,
  maxMargin: 11,
};

export class SeasonsService {
  seasons: Season[];

  private constructor(private storage: KvStorage, seasons: Season[]) {
    this.seasons = seasons;
  }

  static async create(storage: KvStorage): Promise<SeasonsService> {
    const records = await storage.loadSeasons();
    const seasons = records.map((record) => SeasonsService.normalizeSeason(record));
    return new SeasonsService(storage, seasons);
  }

  private static normalizeSeason(season: Season): Season {
    const winnerId = Number(season.seasonWinnerId);
    const normalized: Season = {
      ...season,
      id: Number.isFinite(season.id) ? Number(season.id) : 0,
      name: typeof season.name === "string" && season.name.trim() ? season.name : null,
      startDate: typeof season.startDate === "string" ? season.startDate : null,
      endDate: typeof season.endDate === "string" ? season.endDate : null,
      isActive: Boolean(season.isActive),
      seasonWinnerId: Number.isFinite(winnerId)
        ? winnerId
        : season.seasonWinnerId === null
          ? null
          : undefined,
      mmr: {
        initialRating: Number.isFinite(season.mmr?.initialRating)
          ? season.mmr.initialRating
          : DEFAULT_MMR_CONFIG.initialRating,
        baseCoefficient: Number.isFinite(season.mmr?.baseCoefficient)
          ? season.mmr.baseCoefficient
          : DEFAULT_MMR_CONFIG.baseCoefficient,
        minMargin: Number.isFinite(season.mmr?.minMargin)
          ? season.mmr.minMargin
          : DEFAULT_MMR_CONFIG.minMargin,
        maxMargin: Number.isFinite(season.mmr?.maxMargin)
          ? season.mmr.maxMargin
          : DEFAULT_MMR_CONFIG.maxMargin,
      },
    };

    return normalized;
  }

  listSeasons(): Season[] {
    return [...this.seasons];
  }

  getActiveSeason(): Season {
    const active = this.seasons.find((season) => season.isActive);
    if (active) {
      return active;
    }
    if (this.seasons.length > 0) {
      return this.seasons[this.seasons.length - 1];
    }
    return {
      id: 0,
      name: null,
      startDate: null,
      endDate: null,
      isActive: false,
      mmr: { ...DEFAULT_MMR_CONFIG },
    };
  }

  getMmrConfig(): MmrConfig {
    const season = this.getActiveSeason();
    const mmr = season.mmr ?? DEFAULT_MMR_CONFIG;
    return {
      initialRating: Number.isFinite(mmr.initialRating) ? mmr.initialRating : DEFAULT_MMR_CONFIG.initialRating,
      baseCoefficient: Number.isFinite(mmr.baseCoefficient) ? mmr.baseCoefficient : DEFAULT_MMR_CONFIG.baseCoefficient,
      minMargin: Number.isFinite(mmr.minMargin) ? mmr.minMargin : DEFAULT_MMR_CONFIG.minMargin,
      maxMargin: Number.isFinite(mmr.maxMargin) ? mmr.maxMargin : DEFAULT_MMR_CONFIG.maxMargin,
    };
  }
}
