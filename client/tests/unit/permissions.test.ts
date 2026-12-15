import { describe, expect, it } from "vitest";
import { PERMISSIONS, levelAllows, refusalMessage } from "@/lib/permissions";

// The role table (#263) the server enforces and the browser reads (#267).

describe("levelAllows", () => {
  it("lets members record and edit matches, but not manage players or tournaments", () => {
    expect(levelAllows("member", "match.record")).toBe(true);
    expect(levelAllows("member", "match.update")).toBe(true);
    expect(levelAllows("member", "tournamentMatch.record")).toBe(true);
    expect(levelAllows("member", "match.delete")).toBe(false);
    expect(levelAllows("member", "player.create")).toBe(false);
    expect(levelAllows("member", "tournament.create")).toBe(false);
  });

  it("lets admins do everything in their league but the export, and site admins everything", () => {
    for (const action of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) {
      expect(levelAllows("admin", action)).toBe(action !== "admin.export");
      expect(levelAllows("siteAdmin", action)).toBe(true);
    }
  });

  it("allows nothing without a role", () => {
    expect(levelAllows(null, "match.record")).toBe(false);
  });
});

describe("refusalMessage", () => {
  it("names the role the action needs", () => {
    expect(refusalMessage("match.record")).toBe("Only members of this league can do that");
    expect(refusalMessage("player.create")).toBe("Only league admins can do that");
    expect(refusalMessage("admin.export")).toBe("Only site admins can do that");
  });
});
