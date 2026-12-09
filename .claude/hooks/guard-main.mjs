// PreToolUse (Bash|PowerShell): agents never merge pull requests or push to
// main, because main deploys to ponghub.no. GitHub's "Protect main" ruleset
// lets the owner's login bypass it, and agents use that login, so this hook is
// the guard for agents. It also holds PR titles to conventional commits, which
// .github/workflows/pr-title.yml checks again on GitHub.
import { execFileSync } from "node:child_process";
import { parseCommitTitle, TITLE_HELP } from "../../client/lib/conventionalCommits.ts";
import { readHookInput } from "./lib.mjs";

const PROTECTED = new Set(["main", "master"]);

const MERGE =
  "Blocked: merging is the owner's call (docs/agent-team.md, merge policy). " +
  "Leave the PR open with green checks and say it is ready to merge.";
const PUSH =
  "Blocked: main deploys to production (ponghub.no), so nothing is pushed to it directly. " +
  "Push your branch (git push -u origin HEAD from a feature branch) and open a PR.";

/** Splits a shell command into segments (&&, ||, ;, |, newlines) of words, honouring quotes. */
function segments(command) {
  const result = [[]];
  let word = "";
  let quote = null;
  const endWord = () => {
    if (word) result.at(-1).push(word);
    word = "";
  };
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (/\s/.test(c) && c !== "\n") {
      endWord();
    } else if (c === "\n" || c === ";" || c === "&" || c === "|") {
      endWord();
      if (result.at(-1).length) result.push([]);
    } else {
      word += c;
    }
  }
  endWord();
  return result.filter((s) => s.length);
}

/** Words after `<tool> ... <sub>`, skipping the tool's global options; null if not that command. */
function after(words, tool, sub) {
  const start = words.findIndex((w) => w === tool || w.endsWith(`/${tool}`) || w === `${tool}.exe`);
  if (start === -1) return null;
  const i = words.indexOf(sub, start + 1);
  return i === -1 ? null : words.slice(i + 1);
}

const branchOf = (ref) => ref.replace(/^\+/, "").replace(/^refs\/heads\//, "");

function pushesToMain(args, currentBranch) {
  if (args.some((a) => a === "--all" || a === "--mirror")) return true;
  const deleting = args.some((a) => a === "--delete" || a === "-d");
  const positional = args.filter((a) => !a.startsWith("-"));
  const refspecs = positional.slice(1);
  if (refspecs.length === 0) return !deleting && PROTECTED.has(currentBranch);
  return refspecs.some((spec) => {
    const dst = branchOf(spec.includes(":") ? spec.slice(spec.indexOf(":") + 1) : spec);
    return PROTECTED.has(dst) || (dst === "HEAD" && PROTECTED.has(currentBranch));
  });
}

/** The value of `--title`/`-t` in `gh pr create|edit` arguments, or null without one. */
function titleOf(args) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--title" || args[i] === "-t") return args[i + 1] ?? "";
    if (args[i].startsWith("--title=")) return args[i].slice("--title=".length);
  }
  return null;
}

/** Why the command must not run, or null when it is fine. */
export function blockReason(command, currentBranch) {
  for (const words of segments(command ?? "")) {
    const pr = after(words, "gh", "pr");
    if (pr?.[0] === "merge") return MERGE;
    if (pr?.[0] === "create" || pr?.[0] === "edit") {
      const title = titleOf(pr.slice(1));
      if (title !== null && !parseCommitTitle(title)) return `Blocked: "${title}" isn't a conventional commit. ${TITLE_HELP}`;
    }
    const api = after(words, "gh", "api");
    if (api?.some((a) => /\/pulls\/\d+\/merge\b|mergePullRequest|enablePullRequestAutoMerge/.test(a))) return MERGE;
    const push = after(words, "git", "push");
    if (push && pushesToMain(push, currentBranch)) return PUSH;
  }
  return null;
}

function currentBranchIn(cwd) {
  try {
    return execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

// Only act when run as the hook, not when the tests import blockReason.
if (process.argv[1]?.endsWith("guard-main.mjs")) {
  const input = readHookInput();
  const command = input.tool_input?.command;
  const reason = command ? blockReason(command, currentBranchIn(input.cwd ?? process.cwd())) : null;
  if (reason) {
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
      }),
    );
  }
}
