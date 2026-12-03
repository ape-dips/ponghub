// `pnpm test:e2e` / `pnpm test:visual`: make sure the production build is
// current (prod-build.mjs: reused when inputs are unchanged, queued behind other
// builds), then run Playwright with the given arguments. Building here rather
// than in Playwright's webServer keeps a queued build from hitting its timeout.
//
// Skips the build when PLAYWRIGHT_BASE_URL (app already running, as in CI) or
// PLAYWRIGHT_DEV=1 (dev server) is set.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { keepAwake } from "./keep-awake.mjs";
import { ensureBuild } from "./prod-build.mjs";

keepAwake();

const playwrightEnv = { ...process.env };
if (!process.env.PLAYWRIGHT_BASE_URL && process.env.PLAYWRIGHT_DEV !== "1") {
  // Same environment the servers build with (scripts/e2e-server.mjs, tests/visual/serve.mjs).
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  try {
    await ensureBuild();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], { env: playwrightEnv, stdio: "inherit" });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
