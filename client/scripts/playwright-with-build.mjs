// `pnpm test:e2e` / `pnpm test:visual` / `pnpm test:e2e:accounts`: make sure the
// production build is current (prod-build.mjs: reused when inputs are unchanged,
// queued behind other builds), then run Playwright with the given arguments.
// Building here rather than in Playwright's webServer keeps a queued build from
// hitting its timeout.
//
// Skips the build when PLAYWRIGHT_BASE_URL (app already running, as in CI) or
// PLAYWRIGHT_DEV=1 (dev server) is set. The accounts config always serves its
// own toggle-on build (.next-accounts), so it always builds that one.
//
// Below-normal priority, one Playwright run at a time across the machine, and
// `pnpm test:e2e -- <spec>` running only that spec: see run-playwright.mjs.
import { existsSync } from "node:fs";
import { keepAwake } from "./keep-awake.mjs";
import { lowerPriority } from "./local-load.mjs";
import { accountsBuildEnv, ensureBuild } from "./prod-build.mjs";
import { playwrightArgs, runPlaywright } from "./run-playwright.mjs";

lowerPriority();
keepAwake();

const args = playwrightArgs(process.argv.slice(2));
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

process.exit(await runPlaywright(args, { env: playwrightEnv }));
