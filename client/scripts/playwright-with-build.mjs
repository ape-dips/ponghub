// `pnpm test:e2e` / `pnpm test:visual` / `pnpm test:e2e:accounts`: make sure the
// production build is current (prod-build.mjs: reused when inputs are unchanged,
// queued behind other builds), then run Playwright with the given arguments.
// Building here rather than in Playwright's webServer keeps a queued build from
// hitting its timeout.
//
// Skips the build when PLAYWRIGHT_BASE_URL (app already running, as in CI) or
// PLAYWRIGHT_DEV=1 (dev server) is set. The accounts config always serves its
// own toggle-on build (.next-accounts), so it always builds that one.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { keepAwake } from "./keep-awake.mjs";
import { accountsBuildEnv, ensureBuild } from "./prod-build.mjs";

keepAwake();

const args = process.argv.slice(2);
const accounts = args.some((arg) => arg.includes("playwright.accounts.config"));
const playwrightEnv = { ...process.env };
if (accounts || (!process.env.PLAYWRIGHT_BASE_URL && process.env.PLAYWRIGHT_DEV !== "1")) {
  // Same environment the servers build with (scripts/e2e-server.mjs, tests/visual/serve.mjs).
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  try {
    await ensureBuild(accounts ? accountsBuildEnv() : process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const child = spawn(process.execPath, [cli, ...args], { env: playwrightEnv, stdio: "inherit" });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
