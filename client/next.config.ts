import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import { GIT_LOG_FORMAT, parseGitLog, type ChangelogEntry } from "./lib/changelog";
import { CHANGELOG_EDITS, CHANGELOG_SINCE } from "./lib/changelogEdits";
import { API_CSP, STATIC_SECURITY_HEADERS } from "./lib/securityHeaders";
import { vercelEnvFor } from "./lib/vercelEnv";

const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: __dirname, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

/**
 * The What's New page's entries, from the git history at build time
 * (lib/changelog.ts). Vercel clones only the last 10 commits unless the
 * project sets VERCEL_DEEP_CLONE=true, so a short history gets a warning.
 */
function readChangelog(): ChangelogEntry[] {
  try {
    const oldest = git("log", "--first-parent", "--format=%cs").trim().split("\n").at(-1) ?? "";
    if (oldest > CHANGELOG_SINCE) {
      console.warn(
        `What's New: the git history starts at ${oldest}, after ${CHANGELOG_SINCE}, so older changes are missing. ` +
          "On Vercel, set VERCEL_DEEP_CLONE=true.",
      );
    }
    return parseGitLog(git("log", "--first-parent", `--format=${GIT_LOG_FORMAT}`), CHANGELOG_SINCE, CHANGELOG_EDITS);
  } catch {
    console.warn("What's New: no git history here, so the page is empty.");
    return [];
  }
}

const nextConfig: NextConfig = {
  outputFileTracingRoot: __dirname,
  // Local only: the account UI's e2e builds with the `accounts` toggle on into
  // .next-accounts (scripts/prod-build.mjs, accountsBuildEnv), next to the main build.
  ...(process.env.PONGHUB_DIST_DIR ? { distDir: process.env.PONGHUB_DIST_DIR } : {}),
  env: {
    // On Vercel, the committed .env.vercel.<production|preview> values the
    // project doesn't set itself (lib/vercelEnv.ts).
    ...vercelEnvFor(process.env, (file) => readFileSync(join(__dirname, file), "utf8")),
    // Read by lib/server/changelog.ts; replaced with the value at build time.
    PONGHUB_CHANGELOG: JSON.stringify(readChangelog()),
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: {
    // When a coding agent runs `next dev`/`next build` and an advisory exists,
    // the default reminder exits the command instead of starting it, which
    // breaks unattended agents and Playwright's webServer at random. Security
    // upgrades arrive as Dependabot PRs (security-* groups) instead.
    agentUpgrade: false,
    // Workers for type checking, page data and static generation. The default
    // is one per core less one (19 on a 20-thread laptop) for 17 pages: measured
    // on the owner's laptop, 4 built in 10-13s against 15-28s, with 8 Node
    // processes and 0.4 GB instead of 24 and 1.4 GB. CI and Vercel have ~4 cores
    // and keep 4. Locally 2, so a build leaves the laptop usable (#368).
    cpus: process.env.CI || process.env.VERCEL ? 4 : 2,
  },
  typescript: {
    // Type-check the app only. The default tsconfig.json also covers tests/**
    // and scripts/**, which Next 16.3+ would then fail the build on.
    tsconfigPath: "tsconfig.app.json",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive, nosnippet",
          },
          ...STATIC_SECURITY_HEADERS,
        ],
      },
      // Pages get theirs, with a nonce, from proxy.ts (#362).
      { source: "/backend/:path*", headers: [{ key: "Content-Security-Policy", value: API_CSP }] },
    ];
  },
};

export default nextConfig;
