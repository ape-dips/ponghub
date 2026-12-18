import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { migrationUrl, runVercelMigration } from "@/scripts/vercel-db-migrate.mjs";

const NEON_POOLED = "postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/neondb";
const NEON_DIRECT = "postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/neondb";

/** Runs the step with a fake migration, recording the URL and environment it was given and what was logged. */
async function run(env: Record<string, string>, migrated = true) {
  const urls: string[] = [];
  const envs: Record<string, string | undefined>[] = [];
  const lines: string[] = [];
  const code = await runVercelMigration(env, {
    migrate: (url: string, migrateEnv: Record<string, string | undefined> = {}) => (urls.push(url), envs.push(migrateEnv), migrated),
    log: (line: string) => lines.push(line),
  });
  return { code, urls, lines, envs };
}

describe("migrationUrl", () => {
  it("is null outside Vercel, even with a database URL (local builds, CI)", () => {
    expect(migrationUrl({ DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT })).toBeNull();
  });

  it("prefers Neon's direct connection over the pooled one", () => {
    expect(migrationUrl({ VERCEL_ENV: "preview", DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT })).toBe(NEON_DIRECT);
  });

  it("falls back to DATABASE_URL when there's no direct connection", () => {
    expect(migrationUrl({ VERCEL_ENV: "production", DATABASE_URL: ` ${NEON_POOLED} ` })).toBe(NEON_POOLED);
    expect(migrationUrl({ VERCEL_ENV: "production", DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: " " })).toBe(NEON_POOLED);
  });

  it("is null on Vercel without a database URL", () => {
    expect(migrationUrl({ VERCEL_ENV: "production" })).toBeNull();
    expect(migrationUrl({ VERCEL_ENV: "production", DATABASE_URL: "  " })).toBeNull();
  });
});

describe("runVercelMigration", () => {
  it("skips outside Vercel with one line and succeeds", async () => {
    expect(await run({ DATABASE_URL: NEON_POOLED })).toEqual({
      code: 0,
      urls: [],
      envs: [],
      lines: ["Better Auth tables: skipped, not a Vercel build"],
    });
  });

  it("skips a Vercel build without a database URL with one line and succeeds", async () => {
    expect(await run({ VERCEL_ENV: "production" })).toEqual({
      code: 0,
      urls: [],
      envs: [],
      lines: ["Better Auth tables: skipped, no DATABASE_URL_UNPOOLED or DATABASE_URL on this production build"],
    });
  });

  it("migrates over the direct connection on a Vercel build and names the host, not the credentials", async () => {
    const { envs, ...rest } = await run({ VERCEL_ENV: "preview", DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT });
    expect(rest).toEqual({
      code: 0,
      urls: [NEON_DIRECT],
      lines: ["Better Auth tables: migrating the preview database at ep-x.eu-central-1.aws.neon.tech"],
    });
    expect(envs[0]).toMatchObject({ VERCEL_ENV: "preview", DATABASE_URL: NEON_POOLED, DATABASE_URL_UNPOOLED: NEON_DIRECT });
  });

  // The `auth` CLI loads lib/server/accounts/betterAuth.ts outside the app, where
  // next.config.ts hasn't built the committed values in (#373). Without
  // BETTER_AUTH_URL Better Auth logs "Base URL is not set".
  it("gives the migration the committed .env.vercel.<env> values, so production's base URL is set", async () => {
    const { envs } = await run({ VERCEL_ENV: "production", DATABASE_URL: NEON_POOLED });
    expect(envs[0]).toMatchObject({ VERCEL_ENV: "production", DATABASE_URL: NEON_POOLED, BETTER_AUTH_URL: "https://ponghub.no" });
  });

  it("lets a value set in the Vercel project win over the committed file", async () => {
    const { envs } = await run({ VERCEL_ENV: "production", DATABASE_URL: NEON_POOLED, BETTER_AUTH_URL: "https://override.example" });
    expect(envs[0].BETTER_AUTH_URL).toBe("https://override.example");
  });

  it("fails the build when the migration fails", async () => {
    const { code, lines } = await run({ VERCEL_ENV: "preview", DATABASE_URL: NEON_POOLED }, false);
    expect(code).toBe(1);
    expect(lines.at(-1)).toBe("Better Auth tables: the migration failed, so the build stops (see the output above)");
  });
});

describe("the build script", () => {
  it("runs the migration before next build, and stops if it fails", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts.build).toBe("node ./scripts/vercel-db-migrate.mjs && next build");
  });
});
