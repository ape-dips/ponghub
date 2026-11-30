import { defineConfig } from "@playwright/test";

// Smoke tests against an already-deployed app (the Vercel preview). Read-only:
// see tests/smoke/preview.smoke.ts. Run with `pnpm test:smoke`.
// SMOKE_BASE_URL is required; VERCEL_AUTOMATION_BYPASS_SECRET is only needed
// when the deployment has Deployment Protection enabled.
const baseURL = process.env.SMOKE_BASE_URL;
if (!baseURL) {
  throw new Error("SMOKE_BASE_URL is required, e.g. SMOKE_BASE_URL=https://ponghub-git-x.vercel.app pnpm test:smoke");
}
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: "./tests/smoke",
  testMatch: "*.smoke.ts",
  timeout: 30_000,
  workers: 2,
  retries: 1, // a cold serverless start is not a regression; a second failure is
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
    extraHTTPHeaders: bypass
      ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
      : {},
  },
});
