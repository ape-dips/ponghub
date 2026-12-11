import { describe, expect, it } from "vitest";
import { clearPrefix, prefixPattern } from "@/scripts/clear-redis-prefix.mjs";

// The accounts e2e server clears its namespace on start (#294). It must clear
// exactly that namespace: never another worktree's keys, never the whole database.

/** KEYS and DEL over a plain map, with Redis's glob rules for `*`, `?`, `[...]` and `\`. */
const fakeRedis = (keys: string[]) => {
  const store = new Set(keys);
  const literal = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const globToRegExp = (pattern: string) => {
    let source = "";
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i];
      if (c === "\\") source += literal(pattern[++i]);
      else if (c === "*") source += ".*";
      else if (c === "?") source += ".";
      else if (c === "[") {
        const end = pattern.indexOf("]", i);
        source += pattern.slice(i, end + 1);
        i = end;
      } else source += literal(c);
    }
    return new RegExp(`^${source}$`);
  };
  return {
    store,
    keys: async (pattern: string) => [...store].filter((key) => globToRegExp(pattern).test(key)),
    del: async (list: string[]) => list.forEach((key) => store.delete(key)),
  };
};

describe("clearPrefix", () => {
  it("deletes every key in the namespace and nothing outside it", async () => {
    const redis = fakeRedis([
      "wt-test-infra:accounts:signups:127.0.0.1",
      "wt-test-infra:accounts:auth:user:u1",
      "wt-test-infra:players",
      "wt-other:accounts:signups:127.0.0.1",
      "accounts:signups:127.0.0.1",
    ]);

    expect(await clearPrefix(redis, "wt-test-infra:accounts:")).toBe(2);

    expect([...redis.store]).toEqual(["wt-test-infra:players", "wt-other:accounts:signups:127.0.0.1", "accounts:signups:127.0.0.1"]);
  });

  it("takes glob characters in a folder name literally", async () => {
    const redis = fakeRedis(["wt-a[1]:accounts:x", "wt-a1:accounts:x", "wt-a*b:accounts:x", "wt-aXb:accounts:x"]);

    await clearPrefix(redis, "wt-a[1]:accounts:");
    await clearPrefix(redis, "wt-a*b:accounts:");

    expect([...redis.store]).toEqual(["wt-a1:accounts:x", "wt-aXb:accounts:x"]);
  });

  it("refuses an empty prefix, which would clear the whole database", async () => {
    const redis = fakeRedis(["players", "wt-x:players"]);

    expect(() => prefixPattern("")).toThrow("Refusing to clear an empty Redis prefix");
    await expect(clearPrefix(redis, "")).rejects.toThrow("Refusing to clear an empty Redis prefix");
    expect(redis.store.size).toBe(2);
  });
});
