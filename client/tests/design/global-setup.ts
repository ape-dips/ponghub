// Starts one app per selected dataset (tests/design/apps.ts) for the layout
// checks and design shots; the returned function stops them after the run.
import { spawn } from "node:child_process";
import path from "node:path";
import { selectedDatasets, startApps } from "./apps";

export default async function globalSetup() {
  // Hold off Modern Standby until the runner exits (scripts/keep-awake.mjs).
  // Started as its own process: Playwright loads this file as CommonJS, which
  // can't import that ES module. It's a no-op when verify already holds it.
  if (process.platform === "win32" && !process.env.PONGHUB_KEPT_AWAKE) {
    const script = path.join(__dirname, "../../scripts/keep-awake.mjs");
    spawn(process.execPath, [script, String(process.pid)], { stdio: "ignore", windowsHide: true }).on("error", () => {});
  }
  return startApps(selectedDatasets());
}
