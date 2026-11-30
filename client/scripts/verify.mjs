// `pnpm verify`: what CI checks, on this machine, as fast as it can run.
//
//   1. In parallel: lint, typecheck, unit + integration with coverage floors,
//      and the production build (reused when its inputs are unchanged).
//   2. e2e, then the layout checks, against that build, once all of step 1
//      passed. One after the other: both start production servers.
//
// Output of the parallel steps is buffered and printed per step, so it doesn't
// interleave. The build streams live (it's the long one). Visual regression
// isn't here: its baselines are Linux-only, so it runs in CI.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureBuild } from "./prod-build.mjs";

// Direct paths, as in .claude/hooks/lib.mjs: some packages don't export their bin.
const modules = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules");
const bin = {
  eslint: path.join(modules, "eslint/bin/eslint.js"),
  tsc: path.join(modules, "typescript/bin/tsc"),
  vitest: path.join(modules, "vitest/vitest.mjs"),
  playwright: path.join(modules, "@playwright/test/cli.js"),
};

const run = (name, script, args) =>
  new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, [script, ...args], { env: { ...callerEnv, FORCE_COLOR: "1" } });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => done({ name, ok: code === 0, output, seconds: Math.round((Date.now() - started) / 1000) }));
  });

const timed = async (name, fn) => {
  const started = Date.now();
  try {
    await fn();
    return { name, ok: true, output: "", seconds: Math.round((Date.now() - started) / 1000) };
  } catch (error) {
    return { name, ok: false, output: error.message, seconds: Math.round((Date.now() - started) / 1000) };
  }
};

// The tools get the caller's environment. Only the build sees .env.local, the
// same environment the e2e and visual servers build with.
const callerEnv = { ...process.env };
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const results = await Promise.all([
  // Content cache: re-linting unchanged files is skipped. CI lints without it.
  run("lint", bin.eslint, ["--max-warnings", "0", "--cache", "--cache-strategy", "content", "--cache-location", "node_modules/.cache/eslint/"]),
  run("typecheck", bin.tsc, ["--noEmit", "--project", "tsconfig.json"]),
  run("unit + integration (coverage)", bin.vitest, ["--run", "--coverage"]),
  timed("build", () => ensureBuild()),
]);

for (const r of results) {
  console.log(`\n${r.ok ? "✓" : "✗"} ${r.name} (${r.seconds}s)`);
  if (!r.ok) console.log(r.output.trimEnd());
}
if (results.some((r) => !r.ok)) {
  console.error("\nverify failed before e2e. Fix the steps marked ✗.");
  process.exit(1);
}

const playwright = (args) =>
  new Promise((done) =>
    spawn(process.execPath, [bin.playwright, ...args], { env: callerEnv, stdio: "inherit" }).on("exit", (code) => done(code ?? 1)),
  );

console.log("\n▶ e2e");
const e2e = await playwright(["test"]);
console.log("\n▶ layout checks");
const layout = await playwright(["test", "-c", "playwright.layout.config.ts"]);
const failed = [e2e && "e2e", layout && "layout checks"].filter(Boolean);
if (failed.length) console.error(`\nverify failed: ${failed.join(" and ")}.`);
process.exit(failed.length ? 1 : 0);
