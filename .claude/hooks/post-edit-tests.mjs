// PostToolUse (Edit|Write|MultiEdit), async with asyncRewake: run the Vitest
// suite in the background after each edit and wake Claude only if it fails.
//
// Off by default. Continuous test feedback pays off for cost-optimized models
// but mostly adds noise for frontier models, which the Stop check already
// gates. Turn it on with PONGHUB_HOOK_TESTS_ON_EDIT=1 (e.g. in the "env" of
// .claude/settings.local.json) when running a cheaper model.
import { setTimeout as sleep } from "node:timers/promises";
import { BIN, LINTABLE, clientRelative, feedBack, hasDeps, readHookInput, readState, runNode, tail, writeState } from "./lib.mjs";

if (process.env.PONGHUB_HOOK_TESTS_ON_EDIT !== "1" || !hasDeps) process.exit(0);

const input = readHookInput();
const rel = clientRelative(input.tool_input?.file_path ?? input.tool_response?.filePath);
if (!rel || !LINTABLE.test(rel)) process.exit(0);

// Debounce: a burst of edits triggers one run. Each invocation claims the
// latest slot; only the last one to claim it (and still hold it after the
// run) reports.
const id = `${Date.now()}-${Math.random()}`;
writeState("edit-tests", { id });
await sleep(4000);
if (readState("edit-tests", {}).id !== id) process.exit(0);

const { ok, output } = await runNode(BIN.vitest, ["--run"]);
if (readState("edit-tests", {}).id !== id) process.exit(0); // a newer edit will report
if (!ok) {
  feedBack(
    `Tests fail after your edit to client/${rel}. If this is an intermediate state you are about to finish, carry on; ` +
      `otherwise fix the code (not the test's expectations):\n\n${tail(output, 80)}`,
  );
}
