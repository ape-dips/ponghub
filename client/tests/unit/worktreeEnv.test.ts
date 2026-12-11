import { describe, expect, it } from "vitest";
import { resolveWorktreeEnv } from "@/scripts/worktree-env.mjs";

const main = { toplevel: "C:/code/ponghub", gitDir: "C:/code/ponghub/.git", commonDir: "C:/code/ponghub/.git" };
const wt = (name: string) => ({
  toplevel: `C:/code/ponghub-wt/${name}`,
  gitDir: `C:/code/ponghub/.git/worktrees/${name}`,
  commonDir: "C:/code/ponghub/.git",
});

describe("resolveWorktreeEnv", () => {
  it("keeps port 3000 and unprefixed keys in the main checkout", () => {
    expect(resolveWorktreeEnv(main, {})).toEqual({ port: 3000, e2ePort: 4000, visualPort: 5000, accountsPort: 7000, keyPrefix: "" });
  });

  it("keeps every worktree's accounts server off Redis's port", () => {
    for (let port = 3100; port < 3900; port++) {
      expect(resolveWorktreeEnv(wt("x"), { PORT: String(port) }).accountsPort).not.toBe(6379);
    }
  });

  it("gives a linked worktree its own port and key prefix", () => {
    const env = resolveWorktreeEnv(wt("feature-a"), {});
    expect(env.keyPrefix).toBe("wt-feature-a:");
    expect(env.port).toBeGreaterThanOrEqual(3100);
    expect(env.port).toBeLessThan(3900);
  });

  it("is stable for the same worktree and differs between worktrees", () => {
    expect(resolveWorktreeEnv(wt("feature-a"), {})).toEqual(resolveWorktreeEnv(wt("feature-a"), {}));
    expect(resolveWorktreeEnv(wt("feature-a"), {}).port).not.toBe(resolveWorktreeEnv(wt("feature-b"), {}).port);
  });

  it("lets VISUAL_PORT override the visual server's port", () => {
    expect(resolveWorktreeEnv(main, { VISUAL_PORT: "7000" }).visualPort).toBe(7000);
  });

  it("lets PORT and PONGHUB_KEY_PREFIX override the derived values", () => {
    expect(resolveWorktreeEnv(wt("feature-a"), { PORT: "4321", PONGHUB_KEY_PREFIX: "x:" })).toEqual({
      port: 4321,
      e2ePort: 5321,
      visualPort: 6321,
      accountsPort: 8321,
      keyPrefix: "x:",
    });
  });
});
