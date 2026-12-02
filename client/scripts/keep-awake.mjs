// Keeps Windows out of Modern Standby while a long command or an agent runs.
//
// On laptops with Modern Standby (S0 low power idle), locking the screen lets
// Windows suspend every desktop process once the display turns off: builds,
// test servers, browsers and Claude Code agents freeze until someone unlocks.
// Measured on the owner's laptop: a benchmark froze for 21 minutes, and agents
// stood still through every meeting. keepAwake() asks Windows to keep the
// system and display on (SetThreadExecutionState, the request a video player
// makes) until the given process exits. No admin rights, no settings changed.
//
//   import { keepAwake } from "./keep-awake.mjs"; keepAwake();   // this process
//   node scripts/keep-awake.mjs <pid>                            // another one (agent-worktree.sh)
//
// No-op off Windows, in CI, with PONGHUB_KEEP_AWAKE=0, and in child processes
// of a process that already holds it.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED. Decimal: PowerShell 5
// reads 0x80000003 as a negative Int32. Held until the PowerShell thread exits.
const script = (pid) =>
  "Add-Type -Namespace PongHub -Name Power -MemberDefinition " +
  "'[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint flags);'; " +
  "[void][PongHub.Power]::SetThreadExecutionState([uint32]2147483651); " +
  `while (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 10 }`;

export function keepAwake(pid = process.pid) {
  if (process.platform !== "win32" || process.env.CI || process.env.PONGHUB_KEEP_AWAKE === "0") return;
  if (pid === process.pid && process.env.PONGHUB_KEPT_AWAKE) return;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script(Number(pid))], {
    stdio: "ignore",
    detached: true,
    windowsHide: true,
  });
  child.on("error", () => {}); // no PowerShell: run anyway, just without the guard
  // It waits for us to exit, so we must not wait for it.
  child.unref();
  if (pid === process.pid) process.env.PONGHUB_KEPT_AWAKE = "1"; // children inherit it and skip
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pid = Number(process.argv[2]);
  if (!pid) {
    console.error("Usage: node scripts/keep-awake.mjs <pid>");
    process.exit(1);
  }
  keepAwake(pid);
}
