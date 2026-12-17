// `pnpm verify`: what CI checks, on this machine, cheapest and most often
// broken first, so a failure shows up in seconds rather than after the build.
//
//   1. In parallel: lint, typecheck, unit + integration with coverage floors
//      (about 20s). Stops here if any fails.
//   2. The production builds, reused when their inputs are unchanged: the main
//      one (toggles as in production) and the one with the `accounts` toggle on
//      (.next-accounts). Not in step 1: build and tests together peaked at
//      ~5 GB, and a lint error shouldn't cost a build.
//   3. e2e against the main build, then the account UI's e2e against the
//      accounts build (playwright.accounts.config.ts).
//   4. Layout checks for the pages your change can affect
//      (scripts/design-affected-routes.mjs against main), or none. `--full`
//      checks every page, as CI does on every PR that is ready for review.
//
// Steps 3 and 4 hold one of PONGHUB_BROWSER_SLOTS (default 1) machine-wide
// slots, the same one every local Playwright run takes (run-playwright.mjs), so
// two agents verifying at once take turns with their browsers. Two verifies
// running their browsers together peaked at ~7.5 GB and 150 browser processes,
// leaving the owner's laptop with about 1 GB free. Everything runs at
// below-normal priority (local-load.mjs).
//
// Output of the parallel steps is buffered and printed per step, so it doesn't
// interleave. Visual regression isn't here: its baselines are Linux-only, so it
// runs in CI.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { routes, tournamentRoutes } from "../tests/design/routes.mjs";
import { affectedRoutes, changedFiles, readClientFile } from "./design-affected-routes.mjs";
import { keepAwake } from "./keep-awake.mjs";
import { lowerPriority } from "./local-load.mjs";
import { accountsBuildEnv, ensureBuild } from "./prod-build.mjs";
import { runPlaywright, withBrowserSlot } from "./run-playwright.mjs";

lowerPriority();
keepAwake();
const full = process.argv.includes("--full");

// Direct paths, as in .claude/hooks/lib.mjs: some packages don't export their bin.
const clientDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const modules = path.join(clientDir, "node_modules");
const bin = {
  eslint: path.join(modules, "eslint/bin/eslint.js"),
  tsc: path.join(modules, "typescript/bin/tsc"),
  vitest: path.join(modules, "vitest/vitest.mjs"),
};

// The tools get the caller's environment. Only the build sees .env.local, the
// same environment the e2e and visual servers build with.
const callerEnv = { ...process.env };
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const run = (name, script, args) =>
  new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, [script, ...args], { env: { ...callerEnv, FORCE_COLOR: "1" } });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => done({ name, ok: code === 0, output, seconds: Math.round((Date.now() - started) / 1000) }));
  });

const report = (results, next) => {
  for (const r of results) {
    console.log(`\n${r.ok ? "✓" : "✗"} ${r.name} (${r.seconds}s)`);
    if (!r.ok) console.log(r.output.trimEnd());
  }
  if (results.some((r) => !r.ok)) {
    console.error(`\nverify failed before ${next}. Fix the steps marked ✗.`);
    process.exit(1);
  }
};

console.log("▶ lint, typecheck, unit + integration");
report(
  await Promise.all([
    // Content cache: re-linting unchanged files is skipped. CI lints without it.
    run("lint", bin.eslint, ["--max-warnings", "0", "--cache", "--cache-strategy", "content", "--cache-location", "node_modules/.cache/eslint/"]),
    run("typecheck", bin.tsc, ["--noEmit", "--project", "tsconfig.json"]),
    run("unit + integration (coverage)", bin.vitest, ["--run", "--coverage"]),
  ]),
  "the build",
);

console.log("\n▶ build");
const started = Date.now();
try {
  await ensureBuild();
  await ensureBuild(accountsBuildEnv());
} catch (error) {
  report([{ name: "build", ok: false, output: error.message, seconds: Math.round((Date.now() - started) / 1000) }], "e2e");
}

const playwright = (args, env = {}) => runPlaywright(args, { env: { ...callerEnv, ...env } });

// The layout checks are the heaviest step (every page × 5 widths × 3 datasets,
// one browser per worker). Locally, check what the change can reach; a change
// to the checks themselves runs them all.
let layoutRoutes = null; // null: every page
if (!full) {
  const changed = changedFiles("main", clientDir);
  const affected = affectedRoutes({ changed, routes: [...routes, ...tournamentRoutes], read: readClientFile(clientDir) });
  if (!affected.all && !changed.some((f) => f.startsWith("tests/design/"))) layoutRoutes = affected.routes;
}

async function browserSteps() {
  console.log("\n▶ e2e");
  const main = await playwright(["test"]);
  console.log("\n▶ e2e with the accounts toggle on");
  const e2e = (await playwright(["test", "-c", "playwright.accounts.config.ts"])) || main;
  if (layoutRoutes?.length === 0) {
    console.log("\n▶ layout checks: no page is affected by changes against main, skipped (--full runs them all)");
    return [e2e, 0];
  }
  console.log(`\n▶ layout checks: ${layoutRoutes ? `${layoutRoutes.join(", ")} (affected by changes against main; --full for every page)` : "every page"}`);
  return [e2e, await playwright(["test", "-c", "playwright.layout.config.ts"], layoutRoutes ? { DESIGN_ROUTES: layoutRoutes.join(",") } : {})];
}

const slots = Number(process.env.PONGHUB_BROWSER_SLOTS) || 1;
const [e2e, layout] = await withBrowserSlot(browserSteps, {
  slots,
  onWait: () => console.log(`\n▶ another Playwright run on this machine is using the browsers; waiting for it (PONGHUB_BROWSER_SLOTS=${slots})`),
});

const failed = [e2e && "e2e", layout && "layout checks"].filter(Boolean);
if (failed.length) console.error(`\nverify failed: ${failed.join(" and ")}.`);
process.exit(failed.length ? 1 : 0);
