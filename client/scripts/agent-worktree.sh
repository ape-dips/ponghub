#!/usr/bin/env bash
# Start a Claude Code agent on one issue in its own git worktree, under herdr.
# See docs/agent-team.md for roles, model choice and the rules every agent follows.
#
#   client/scripts/agent-worktree.sh start <issue> <slug> <model> <effort> <prompt-file> [base-branch]
#   client/scripts/agent-worktree.sh remove <slug>     # after the PR is merged or closed
#
#   model:  opus | sonnet       effort: low | medium | high | xhigh
#   base:   branch to start from (default: origin/main); ignored when task/<issue>-<slug>
#           already exists locally or on origin, which is resumed instead
#
# Env: HC (herdr CLI, default "hc"), PONGHUB_WORKTREES (default: ../ponghub-wt
# next to the repo). The effort is always passed explicitly: otherwise the agent
# inherits CLAUDE_EFFORT from whichever session launched it.
set -euo pipefail

ROOT=$(git rev-parse --show-toplevel)
WT_ROOT=${PONGHUB_WORKTREES:-$(dirname "$ROOT")/ponghub-wt}
HC=${HC:-hc}

start() {
  local issue=$1 slug=$2 model=$3 effort=$4 prompt_file=$5 base=${6:-origin/main}
  local wt="$WT_ROOT/$slug" branch="task/$issue-$slug"
  [ -f "$prompt_file" ] || { echo "No prompt file: $prompt_file" >&2; exit 1; }

  git -C "$ROOT" fetch -q origin
  # Resume an existing task branch (local or on origin) instead of failing on -b.
  if git -C "$ROOT" show-ref -q --verify "refs/heads/$branch"; then
    git -C "$ROOT" worktree add -q "$wt" "$branch"
  elif git -C "$ROOT" show-ref -q --verify "refs/remotes/origin/$branch"; then
    git -C "$ROOT" worktree add -q "$wt" -b "$branch" --track "origin/$branch"
  else
    git -C "$ROOT" worktree add -q "$wt" -b "$branch" "$base"
  fi
  cp "$ROOT/client/.env.local" "$wt/client/.env.local"
  (cd "$wt/client" && pnpm install --frozen-lockfile --prefer-offline >/dev/null)

  local prompt
  prompt="$(cat "$ROOT/docs/agent-team.md")

---
You are working on issue #$issue in worktree $wt on branch $branch (from $base).

$(cat "$prompt_file")"

  local cwd=$wt
  command -v cygpath >/dev/null && cwd=$(cygpath -w "$wt")
  # Parented to the launching terminal, so the agent shows under it in the herdr tree.
  local started pid
  started=$("$HC" run --json --bg --outlive-parent --name "i$issue-$slug" --label "issue=$issue" --cwd "$cwd" \
    claude --model "$model" --effort "$effort" --permission-mode auto -n "#$issue $slug" "$prompt")
  echo "$started"
  # Keep Windows out of Modern Standby while the agent runs: locked, the laptop
  # would otherwise freeze it until someone unlocks (scripts/keep-awake.mjs).
  # And run it at below-normal priority, so everything it starts (builds,
  # servers, browsers) inherits that and yields to the owner's apps
  # (scripts/local-load.mjs; PONGHUB_PRIORITY=normal turns it off).
  local address
  address=$(node -e 'try { console.log(JSON.parse(process.argv[1]).address ?? "") } catch { console.log("") }' "$started")
  pid=$([ -n "$address" ] && "$HC" get --json "$address" | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { try { console.log(JSON.parse(s).pid ?? "") } catch { console.log("") } })')
  if [ -n "$pid" ]; then
    node "$ROOT/client/scripts/keep-awake.mjs" "$pid"
    (cd "$ROOT/client" && node -e 'import("./scripts/local-load.mjs").then((m) => m.lowerPriority(Number(process.argv[1])))' "$pid")
  fi
}

remove() {
  local slug=$1 wt="$WT_ROOT/$1"
  local prefix="" database="" top
  # Only a healthy linked worktree of this repo has its own Redis prefix and
  # databases. If its .git link is broken, git resolves an outer repo (or the
  # main checkout) and worktree-env would name the main checkout's data, so
  # leave Redis and Postgres alone then.
  top=$(git -C "$wt" rev-parse --show-toplevel 2>/dev/null)
  if [ -f "$wt/.git" ] && [ -n "$top" ] && [ "$(cd "$wt" && pwd -P)" = "$(cd "$top" && pwd -P)" ]; then
    prefix=$(cd "$wt/client" && node -e 'import("./scripts/worktree-env.mjs").then(m => console.log(m.currentWorktreeEnv().keyPrefix))')
    database=$(cd "$wt/client" && node -e 'import("./scripts/worktree-env.mjs").then(m => { const u = m.currentWorktreeEnv().databaseUrl; console.log(u, m.databaseWithSuffix(u, "_accounts")) })')
  else
    echo "$wt is not a linked worktree of this repo: leaving Redis and Postgres alone"
  fi
  # Belt and braces: a worktree's data is always under wt-<folder>: and ponghub_wt_<folder>.
  case "$prefix" in wt-*) ;; *) prefix="" ;; esac
  case "$database" in *"/ponghub_wt_"*) ;; *) database="" ;; esac
  # Servers and test runs started from the worktree outlive the agent that
  # started them (on Windows, stopping a shell leaves its children running).
  node "$ROOT/client/scripts/kill-worktree-processes.mjs" "$wt"
  git -C "$ROOT" worktree remove --force "$wt" || rm -rf "$wt"
  git -C "$ROOT" worktree prune
  # Drop the worktree's Redis namespace (and the visual suite's, nested under it).
  if [ -n "$prefix" ]; then
    (cd "$ROOT/client" && PREFIX="$prefix" node -e '
      const { createClient } = require("redis");
      (async () => {
        const c = createClient({ url: process.env.REDIS_URL });
        await c.connect();
        const keys = await c.keys(process.env.PREFIX + "*");
        if (keys.length) await c.del(keys);
        console.log(`Removed ${keys.length} Redis keys under ${process.env.PREFIX}`);
        await c.quit();
      })();')
  fi
  # And its Postgres databases (#351). Skipped with a warning when Postgres isn't running.
  if [ -n "$database" ]; then
    # shellcheck disable=SC2086 # two URLs, split on purpose
    (cd "$ROOT/client" && node scripts/local-db.mjs drop $database) || echo "Postgres databases not dropped: $database"
  fi
}

cmd=${1:-}; shift || true
case "$cmd" in
  start) start "$@" ;;
  remove) remove "$@" ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
