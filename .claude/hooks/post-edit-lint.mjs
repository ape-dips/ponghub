// PostToolUse (Edit|Write|MultiEdit), async with asyncRewake: lint the files
// Claude changed, in the background, and wake Claude only if ESLint finds
// problems, so boundary, file-length and React Compiler violations still come
// back while the work is fresh.
//
// Why background and debounced: almost all of an ESLint run is start-up
// (loading its plugins), not linting. On the owner's Windows laptop one file
// took 7-27s, of which the rules took 0.5s, and linting the whole project with
// its cache took no longer. Blocking every edit on that made each edit wait,
// and a burst of edits (or several agents) ran one ESLint per edit at once.
// Now edits within a few seconds of each other share one run. The Stop check
// still lints every changed file before the turn ends.
import { existsSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { BIN, LINTABLE, clientDir, clientRelative, feedBack, hasDeps, readHookInput, readState, runNode, tail, writeState } from "./lib.mjs";

const input = readHookInput();
const rel = clientRelative(input.tool_input?.file_path ?? input.tool_response?.filePath);
if (!rel || !LINTABLE.test(rel) || !hasDeps) process.exit(0);

// Debounce: each edit adds its file and claims the latest slot; only the last
// claimant lints, covering every file added since the previous run.
const id = `${Date.now()}-${Math.random()}`;
const before = readState("edit-lint", { pending: [] });
writeState("edit-lint", { id, pending: [...new Set([...(before.pending ?? []), rel])] });
await sleep(3000);
const claimed = readState("edit-lint", {});
if (claimed.id !== id) process.exit(0);
writeState("edit-lint", { id, pending: [] });

const files = (claimed.pending ?? []).filter((file) => existsSync(path.join(clientDir, file)));
if (!files.length) process.exit(0);
const { ok, output } = await runNode(BIN.eslint, ["--max-warnings", "0", "--no-warn-ignored", ...files]);
if (!ok) {
  const which = files.map((file) => `client/${file}`).join(", ");
  feedBack(`ESLint found problems in ${which}. Fix them now; each message says what to do instead:\n\n${tail(output, 60)}`);
}
