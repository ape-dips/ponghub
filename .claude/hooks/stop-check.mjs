// Stop: before Claude finishes a turn that changed client/, run typecheck,
// lint (changed files) and the full Vitest suite. On failure, exit 2 so Claude
// keeps working with the errors in front of it. The deterministic final gate.
//
// - Skips when nothing in client/ changed, or nothing changed since the last
//   green run (so answering a question doesn't cost a test run).
// - Gives up blocking after 3 consecutive failures and tells the user instead,
//   so a genuinely stuck agent can't loop forever.
// - e2e is not run here (needs a server); CI runs it.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { BIN, LINTABLE, clientDir, feedBack, hasDeps, projectDir, readHookInput, readState, runNode, tail, writeState } from "./lib.mjs";

const MAX_BLOCKS = 3;

readHookInput();
if (!hasDeps) process.exit(0);

const git = (...args) => execFileSync("git", args, { cwd: projectDir, encoding: "utf8" });
let changed;
try {
  changed = git("status", "--porcelain", "--untracked-files=all", "--", "client")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3).replace(/^"|"$/g, "").split(" -> ").pop())
    .filter((file) => !file.startsWith("client/test-results/") && !file.startsWith("client/coverage/"));
} catch {
  process.exit(0); // not a git checkout
}
if (changed.length === 0) process.exit(0);

// Fingerprint of the working tree's client/ changes, including untracked files.
const hash = createHash("sha256").update(git("diff", "HEAD", "--", "client"));
for (const file of changed.sort()) {
  hash.update(file);
  try {
    hash.update(readFileSync(path.join(projectDir, file)));
  } catch {
    hash.update("<deleted>");
  }
}
const fingerprint = hash.digest("hex");
const state = readState("stop-check", { green: null, blocks: 0 });
if (state.green === fingerprint) process.exit(0);

const toLint = changed
  .filter((file) => LINTABLE.test(file))
  .map((file) => path.relative(clientDir, path.join(projectDir, file)))
  .filter((file) => {
    try {
      readFileSync(path.join(clientDir, file));
      return true;
    } catch {
      return false; // deleted
    }
  });

const [types, lint, tests] = await Promise.all([
  runNode(BIN.tsc, ["--noEmit", "--project", "tsconfig.json"]),
  toLint.length ? runNode(BIN.eslint, ["--max-warnings", "0", "--no-warn-ignored", ...toLint]) : { ok: true, output: "" },
  runNode(BIN.vitest, ["--run"]),
]);

if (types.ok && lint.ok && tests.ok) {
  writeState("stop-check", { green: fingerprint, blocks: 0 });
  process.exit(0);
}

const sections = [];
if (!types.ok) sections.push(`## Typecheck (pnpm typecheck)\n${tail(types.output, 30)}`);
if (!lint.ok) sections.push(`## Lint (changed files)\n${tail(lint.output, 50)}`);
if (!tests.ok) sections.push(`## Tests (pnpm test:unit)\n${tail(tests.output, 80)}`);
const report = sections.join("\n\n");

const blocks = state.blocks + 1;
writeState("stop-check", { green: state.green, blocks });
if (blocks > MAX_BLOCKS) {
  writeState("stop-check", { green: state.green, blocks: 0 });
  process.stdout.write(
    JSON.stringify({
      systemMessage: `Stop check still failing after ${MAX_BLOCKS} attempts; letting Claude stop. Run \`pnpm verify\` in client/ to see the failures.`,
    }),
  );
  process.exit(0);
}

feedBack(
  `Before finishing: your changes in client/ break the checks below (attempt ${blocks}/${MAX_BLOCKS}). ` +
    `Fix the code. Don't weaken tests, coverage floors or lint rules to get past this. If a failure is unrelated ` +
    `to your change or you can't fix it, stop and explain that to the user instead.\n\n${report}`,
);
