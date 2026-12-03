// Shared test-data builders. When a domain type gains a required field, add a
// default here instead of touching every test that builds one.
import { DEFAULT_MMR_CONFIG } from "@/lib/config";
import type { Match, MmrConfig, Player, Season, Tournament } from "@/lib/types";

export function makePlayer(overrides: Partial<Player> & Pick<Player, "id">): Player {
  return { name: `Player ${overrides.id}`, seasons: {}, ...overrides };
}

export function makePlayers(...names: string[]): Player[] {
  return names.map((name, index) => makePlayer({ id: index + 1, name }));
}

export function makeMmrConfig(overrides: Partial<MmrConfig> = {}): MmrConfig {
  return { ...DEFAULT_MMR_CONFIG, ...overrides };
}

export function makeSeason(overrides: Partial<Season> = {}): Season {
  return {
    id: 1,
    name: null,
    startDate: null,
    endDate: null,
    isActive: true,
    mmr: makeMmrConfig(),
    ...overrides,
  };
}

export function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: "t1",
    name: "Office Cup",
    createdAt: "2026-01-01T12:00:00.000Z",
    status: "active",
    participantIds: [],
    matches: [],
    ...overrides,
  };
}

export function makeMatch(
  overrides: Partial<Match> & Pick<Match, "id" | "playerIds" | "winnerId">,
): Match {
  return { recordedAt: "2026-01-01T12:00:00.000Z", scores: [11, 5], ...overrides };
}
