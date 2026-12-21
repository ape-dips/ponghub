// Port and Redis key prefix for the current git worktree, so several agents can
// run `pnpm dev` and `pnpm test:e2e` side by side without sharing a server or data.
//
//   main checkout   → port 3000, no prefix (same as before)
//   linked worktree → port 3100–3899 hashed from its path, prefix "wt-<name>:"
//
// PORT and PONGHUB_KEY_PREFIX override the derived values. e2ePort (port + 1000)
// and visualPort (port + 2000, VISUAL_PORT overrides) serve the production build
// for e2e (scripts/e2e-server.mjs) and visual regression (tests/visual/serve.mjs).
// accountsPort (port + 4000) serves the build with the `accounts` toggle on, for
// the account UI's e2e (e2e-server.mjs --accounts, playwright.accounts.config.ts).
//
// databaseUrl: this worktree's database in the local Postgres container (#351),
// "ponghub" in the main checkout and "ponghub_wt_<name>" in a linked worktree.
// DATABASE_URL overrides it. scripts/db-migrate.mjs creates it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";

const norm = (p) => path.resolve(p).split(path.sep).join("/").toLowerCase();

export const resolveWorktreeEnv = ({ toplevel, gitDir, commonDir }, env) => {
  const isMain = norm(gitDir) === norm(commonDir);
  const name = path.basename(toplevel).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const hash = createHash("sha1").update(norm(toplevel)).digest().readUInt32BE(0);
  const port = env.PORT ? Number(env.PORT) : isMain ? 3000 : 3100 + (hash % 800);
  const database = isMain ? "ponghub" : `ponghub_wt_${name.replace(/-/g, "_")}`;
  return withPorts(port, env.PONGHUB_KEY_PREFIX ?? (isMain ? "" : `wt-${name}:`), database, env);
};

const withPorts = (port, keyPrefix, database, env) => ({
  port,
  e2ePort: port + 1000,
  visualPort: env.VISUAL_PORT ? Number(env.VISUAL_PORT) : port + 2000,
  // + 4000, not + 3000: worktree ports + 3000 (6100–6899) would include Redis's 6379.
  accountsPort: port + 4000,
  keyPrefix,
  databaseUrl: env.DATABASE_URL?.trim() || `${LOCAL_DATABASE_SERVER}/${database}`,
});

// The Postgres container `pnpm redis:up` starts (docker-compose.redis.yml). Local only.
export const LOCAL_DATABASE_SERVER = "postgres://ponghub:ponghub@localhost:5432";

// A second database next to the one in `url`, on the same server with the same
// options: the accounts e2e server's own database, like its own Redis prefix.
export const databaseWithSuffix = (url, suffix) => {
  const parsed = new URL(url);
  parsed.pathname = `${parsed.pathname}${suffix}`;
  return parsed.toString();
};

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

export const currentWorktreeEnv = (env = process.env) => {
  try {
    return resolveWorktreeEnv(
      {
        toplevel: git("rev-parse", "--show-toplevel"),
        gitDir: git("rev-parse", "--absolute-git-dir"),
        commonDir: path.resolve(git("rev-parse", "--git-common-dir")),
      },
      env,
    );
  } catch {
    // Not a git checkout (e.g. a tarball): behave like the main checkout.
    return withPorts(env.PORT ? Number(env.PORT) : 3000, env.PONGHUB_KEY_PREFIX ?? "", "ponghub", env);
  }
};

// Shared secret for local dev and e2e when .env.local doesn't set one, so auth
// behaves like production and e2e can log in without setup. Local-only: Vercel
// never runs scripts/dev.mjs, and production sets its own secret.
export const LOCAL_SHARED_SECRET = "ponghub-local";

// The account session signing key for local dev and e2e when .env.local doesn't
// set PONGHUB_AUTH_SECRET. Account sessions are never signed with the shared code
// (#280), so without this the account routes would answer 503 locally.
// Local-only, like LOCAL_SHARED_SECRET; production sets its own.
export const LOCAL_AUTH_SECRET = "ponghub-local-sessions";

// Better Auth's signing key (#351) for local dev and e2e when .env.local doesn't
// set BETTER_AUTH_SECRET. It wants 32+ random characters. Public, so local-only,
// like the two above.
export const LOCAL_BETTER_AUTH_SECRET = "local-jpLWRily5Kr2XfYtCuUflB2fqyaX7dtz";

// Where the accounts e2e server writes the emails it doesn't send (PONGHUB_MAIL_OUTBOX,
// lib/server/accounts/mail.ts), so a test can open the verification link (#355).
// Relative to client/; each worktree has its own test-results/.
export const E2E_MAIL_OUTBOX = "test-results/accounts-mail.jsonl";

// Where `pnpm redis:seed` writes (scripts/seed-local-redis.mjs): this worktree's
// Redis prefix and Postgres database (#336), unless PONGHUB_KEY_PREFIX (or the
// older KEY_PREFIX) and DATABASE_URL say otherwise. `worktree` is what
// resolveWorktreeEnv() returned for `env`.
export const seedTarget = (env, worktree) => ({
  keyPrefix: env.PONGHUB_KEY_PREFIX ?? env.KEY_PREFIX ?? worktree.keyPrefix,
  databaseUrl: worktree.databaseUrl,
});
