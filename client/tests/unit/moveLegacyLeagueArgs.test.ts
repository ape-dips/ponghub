import { describe, expect, it } from "vitest";
import { localRedisUrl, parseArgs } from "../../scripts/move-legacy-league.mjs";

// The legacy league move (#413) runs only against a target it was given, and
// only changes anything with --apply.

describe("pnpm league:move-legacy's arguments", () => {
  it.each([[[]], [["--apply"]], [["--target"]], [["--target", "prod"]], [["--target=staging", "--apply"]]])(
    "refuses %j: the target must be given explicitly",
    (argv) => {
      expect(() => parseArgs(argv)).toThrow(/Give the target explicitly/);
    },
  );

  it.each(["local", "preview", "production"])("is a dry run against %s without --apply", (target) => {
    expect(parseArgs(["--", "--target", target])).toEqual({ target, apply: false });
    expect(parseArgs([`--target=${target}`, "--dry-run"])).toEqual({ target, apply: false });
  });

  it("applies only with --apply", () => {
    expect(parseArgs(["--target", "production", "--apply"])).toEqual({ target: "production", apply: true });
  });

  it("refuses unknown arguments and --apply with --dry-run", () => {
    expect(() => parseArgs(["--target", "local", "--force"])).toThrow(/Unknown argument "--force"/);
    expect(() => parseArgs(["--target", "local", "--apply", "--dry-run"])).toThrow(/not both/);
  });
});

describe("--target local", () => {
  it("uses Redis on this machine, by default localhost:6379", () => {
    expect(localRedisUrl(undefined)).toBe("redis://localhost:6379");
    expect(localRedisUrl("redis://127.0.0.1:6380")).toBe("redis://127.0.0.1:6380");
  });

  it("refuses any other Redis, such as production's REDIS_URL from .env.production.local", () => {
    expect(() => localRedisUrl("rediss://default:secret@example.upstash.io:6379")).toThrow(/only uses Redis on this machine, not example.upstash.io/);
  });
});
