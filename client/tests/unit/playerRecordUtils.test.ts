import { describe, expect, it } from "vitest";
import { normalizeMatchups, serializeMatchups } from "@/features/players/domain/playerRecordUtils";

describe("player record utils", () => {
  it("normalizes matchup snapshots", () => {
    const raw = {
      "2": { wins: 3, losses: 1, lastPlayedAt: "2024-01-01", lastMatchId: "10" },
      "bad": { wins: 1 },
    };

    const normalized = normalizeMatchups(raw);
    expect(normalized["2"]?.wins).toBe(3);
    expect(normalized["2"]?.lastMatchId).toBe(10);
    expect(normalized["bad"]).toBeUndefined();
  });

  it("serializes matchups with opponent names", () => {
    const raw = {
      "2": { wins: 2, losses: 1, lastPlayedAt: "2024-01-01", lastMatchId: 4 },
    };

    const payload = serializeMatchups(raw, (id) => (id === 2 ? "Taylor" : undefined));
    expect(payload).toHaveLength(1);
    expect(payload[0]?.opponentName).toBe("Taylor");
    expect(payload[0]?.total).toBe(3);
  });
});
