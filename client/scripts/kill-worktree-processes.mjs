// Stops the Node processes (dev and e2e servers, test runners, with their
// browsers) still running from a worktree, before agent-worktree.sh removes it.
//
//   node scripts/kill-worktree-processes.mjs <worktree-dir>
//
// On Windows, stopping a shell or an agent leaves the programs it started
// running: a dev server "stopped" this way kept 800 MB, and a removed
// worktree's servers live on until reboot. Matches node processes whose
// command line names the worktree, and ends each with its children
// (taskkill /T), so browsers a test runner started go too.
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node scripts/kill-worktree-processes.mjs <worktree-dir>");
  process.exit(1);
}

// Command lines spell the path either way: C:\Users\…, C:/Users/… or /c/Users/….
const absolute = path.resolve(dir.replace(/^\/([a-z])\//i, "$1:/"));
const spellings = [absolute, absolute.replaceAll("\\", "/")].map((s) => s.toLowerCase());

function nodeProcesses() {
  if (process.platform === "win32") {
    const json = execFileSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId, CommandLine | ConvertTo-Json"],
      { encoding: "utf8" },
    );
    const list = json.trim() ? JSON.parse(json) : [];
    return (Array.isArray(list) ? list : [list]).map((p) => ({ pid: p.ProcessId, command: p.CommandLine ?? "" }));
  }
  return execFileSync("ps", ["-eo", "pid=,args="], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim().match(/^(\d+)\s+(.*)$/))
    .filter((m) => m && /\bnode\b/.test(m[2]))
    .map((m) => ({ pid: Number(m[1]), command: m[2] }));
}

const mine = nodeProcesses().filter((p) => p.pid !== process.pid && spellings.some((s) => p.command.toLowerCase().includes(s)));
for (const { pid, command } of mine) {
  const result =
    process.platform === "win32"
      ? spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore" })
      : spawnSync("kill", [String(pid)], { stdio: "ignore" });
  console.log(`${result.status === 0 ? "Stopped" : "Could not stop"} ${pid}: ${command.slice(0, 120)}`);
}
if (!mine.length) console.log(`No processes running from ${absolute}.`);
