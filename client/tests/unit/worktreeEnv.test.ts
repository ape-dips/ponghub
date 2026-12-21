import { describe, expect, it } from "vitest";
import { LOCAL_DATABASE_SERVER, databaseWithSuffix, resolveWorktreeEnv, seedTarget } from "@/scripts/worktree-env.mjs";

const main = { toplevel: "C:/code/ponghub", gitDir: "C:/code/ponghub/.git", commonDir: "C:/code/ponghub/.git" };
const wt = (name: string) => ({
  toplevel: `C:/code/ponghub-wt/${name}`,
  gitDir: `C:/code/ponghub/.git/worktrees/${name}`,
  commonDir: "C:/code/ponghub/.git",
});

describe("resolveWorktreeEnv", () => {
  it("keeps port 3000 and unprefixed keys in the main checkout", () => {
    expect(resolveWorktreeEnv(main, {})).toEqual({ port: 3000, e2ePort: 4000, visualPort: 5000, accountsPort: 7000, keyPrefix: "", databaseUrl: `${LOCAL_DATABASE_SERVER}/ponghub` });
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
      databaseUrl: `${LOCAL_DATABASE_SERVER}/ponghub_wt_feature_a`,
    });
  });

  it("gives a linked worktree its own Postgres database (#351)", () => {
    expect(LOCAL_DATABASE_SERVER).toBe("postgres://ponghub:ponghub@localhost:5432");
    expect(resolveWorktreeEnv(wt("St-Postgres.2"), {}).databaseUrl).toBe(`${LOCAL_DATABASE_SERVER}/ponghub_wt_st_postgres_2`);
  });

  it("lets DATABASE_URL override the derived database", () => {
    expect(resolveWorktreeEnv(wt("feature-a"), { DATABASE_URL: "postgres://u:p@db:5432/x" }).databaseUrl).toBe(
      "postgres://u:p@db:5432/x",
    );
  });
});

describe("databaseWithSuffix", () => {
  it("names a second database next to the worktree's, keeping the server and options", () => {
    expect(databaseWithSuffix(`${LOCAL_DATABASE_SERVER}/ponghub_wt_a`, "_accounts")).toBe(
      `${LOCAL_DATABASE_SERVER}/ponghub_wt_a_accounts`,
    );
    expect(databaseWithSuffix("postgres://u:p@db:5432/x?sslmode=require", "_accounts")).toBe(
      "postgres://u:p@db:5432/x_accounts?sslmode=require",
    );
  });
});

describe("seedTarget (pnpm redis:seed)", () => {
  it("seeds a linked worktree's own prefix and database, not the main checkout's", () => {
    expect(seedTarget({}, resolveWorktreeEnv(wt("feature-a"), {}))).toEqual({
      keyPrefix: "wt-feature-a:",
      databaseUrl: `${LOCAL_DATABASE_SERVER}/ponghub_wt_feature_a`,
    });
  });

  it("seeds the main checkout unprefixed, as before", () => {
    expect(seedTarget({}, resolveWorktreeEnv(main, {}))).toEqual({
      keyPrefix: "",
      databaseUrl: `${LOCAL_DATABASE_SERVER}/ponghub`,
    });
  });

  it("lets PONGHUB_KEY_PREFIX, KEY_PREFIX and DATABASE_URL override the worktree's", () => {
    const env = { PONGHUB_KEY_PREFIX: "x:", DATABASE_URL: "postgres://u:p@db:5432/x" };
    expect(seedTarget(env, resolveWorktreeEnv(wt("feature-a"), env))).toEqual({
      keyPrefix: "x:",
      databaseUrl: "postgres://u:p@db:5432/x",
    });
    expect(seedTarget({ KEY_PREFIX: "old:" }, resolveWorktreeEnv(wt("feature-a"), {})).keyPrefix).toBe("old:");
  });

  it("lets an empty PONGHUB_KEY_PREFIX mean no prefix inside a worktree", () => {
    const env = { PONGHUB_KEY_PREFIX: "" };
    expect(seedTarget(env, resolveWorktreeEnv(wt("feature-a"), env)).keyPrefix).toBe("");
  });
});
