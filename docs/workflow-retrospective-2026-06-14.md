# Workflow Retrospective — Medium Features (F06–F12)
**Date:** 2026-06-14  
**Workflow:** `medium-features-workflow.js`  
**Agents spawned:** 16 (4 worktree + merge + validate-and-pr + 9 pre-fetch + branch-setup)

---

## What the workflow did

Four parallel Claude agents, each in an isolated git worktree, implemented 7 features across 4 groupings (leaderboard, match form, tournament, stats). A fifth agent merged the branches; a sixth ran the full test suite and created the PR.

The features shipped successfully, but the agent transcripts revealed several recurring inefficiencies that are worth fixing before running another workflow of this type.

---

## Issue 1 — Dev server startup consumed ~40% of worktree shell calls

**Agents affected:** All 4 worktree agents + validate-and-pr  
**Waste:** ~60 tool calls across the run

### What happened

Every worktree agent went through the same discovery loop:

1. Try to start dev server (`pnpm dev -- --port NNNN`)
2. Server fails silently — no `.env.local` in the worktree
3. Agent gropes around with 3 `ls` / `cat` commands to discover the env file is missing
4. Copies `.env.local` from the main project
5. Tries again; port is already in use from the failed first attempt
6. `netstat` → kill PID via PowerShell → try again
7. Sleep 8–12 seconds → check log → sleep again → check again

WF-LEADERBOARD: **19 of 31 shell calls** were dev-server related.  
WF-STATS: **21 PowerShell calls** — worst case.

### Root cause

Worktrees are created with `isolation: 'worktree'` by the workflow framework. `.env.local` is gitignored and therefore not present in the new worktree. No agent prompt mentioned this; every agent had to discover it from scratch.

### Fix applied

Each worktree agent prompt now includes an explicit pre-flight step at the top of "Required steps":

> Before starting the dev server, your worktree has no `.env.local`.  
> Run: `Copy-Item C:\Users\Aksel\ponghub\client\.env.local -Destination .\client\.env.local -Force`

---

## Issue 2 — validate-and-pr ran lint 4× and tests 3× before making any change

**Agent:** validate-and-pr (863 KB, 49 tool calls)  
**Waste:** ~8 tool calls

### What happened

The actual command sequence at the top of the agent's run:

```
[1] Bash:        rtk pnpm test:unit      ← run 1
[2] Bash:        rtk pnpm lint
[3] PowerShell:  rtk pnpm test:unit      ← run 2 (Bash output looked uncertain; retried via PS)
[4] PowerShell:  rtk pnpm lint
[5] PowerShell:  pnpm test:unit          ← run 3 (dropped rtk; output still seemed off)
[6] PowerShell:  pnpm lint               ← lint run 3
[7] PowerShell:  pnpm lint               ← lint run 4!
```

The agent oscillated between Bash and PowerShell because neither the prompt nor its prior context specified which shell to use on Windows. It also re-ran after each switch to verify the results were equivalent.

### Fix applied

The validate-and-pr prompt now contains an explicit directive:

> Use PowerShell for ALL commands. Never use the Bash tool.  
> Run `pnpm test:unit` and `pnpm lint` exactly ONCE each at the start. Do not re-run unless a failure needs fixing.

---

## Issue 3 — `PlayerInsights.tsx` read 6× in one agent, 4× in another

**Agents affected:** WF-LEADERBOARD (6×), WF-MATCH (4×)  
**Waste:** 8 redundant Read calls across 2 agents

### What happened

`PlayerInsights.tsx` was not in the 9 pre-fetched files. Both F09 (compare page) and F06 (matchup page) needed it to understand where to inject links. Each agent read it, then read it again while writing their component, then again to verify the final state. 10 reads of the same file total.

### Fix applied

`components/PlayerInsights.tsx` added to the Phase 2 pre-fetch parallel array. It feeds into the SHARED context block seen by the two agents that need it.

---

## Issue 4 — Chrome DevTools schema loaded 2–4× per agent (ToolSearch retries)

**Agents affected:** All worktree agents + validate-and-pr  
**Waste:** ~8 tool calls

### What happened

Each agent called `ToolSearch` to load the Chrome DevTools MCP schema. WF-MATCH called it **4 times** — the schema slipped out of the working context mid-session and had to be re-fetched. Each call is a full round-trip with a response.

### Fix applied

Each agent prompt now contains an explicit instruction to load all Chrome DevTools tools in a single ToolSearch call **before any other work**:

```
Before writing any code, load Chrome DevTools tools once:
ToolSearch: "select:mcp__plugin_chrome-devtools-mcp_chrome-devtools__navigate_page,
  mcp__plugin_chrome-devtools-mcp_chrome-devtools__take_screenshot,
  mcp__plugin_chrome-devtools-mcp_chrome-devtools__emulate,
  mcp__plugin_chrome-devtools-mcp_chrome-devtools__evaluate_script,
  mcp__plugin_chrome-devtools-mcp_chrome-devtools__list_pages"
Do not call ToolSearch again.
```

---

## Issue 5 — `.claire` typo in 2 agents caused failed tool calls

**Agents affected:** WF-LEADERBOARD (call #35), WF-STATS (call #69)  
**Waste:** 2 failed calls + retries

### What happened

Two agents generated shell commands with `.claire/worktrees/...` instead of `.claude/worktrees/...` — a copy-paste error introduced when the master workflow script was written. The agents were building the worktree path by hand rather than discovering it.

### Fix applied

Every agent prompt now instructs:

> Never type the worktree path manually. Discover it with `(Get-Location).Path` or navigate using relative paths. The `.claude` directory (note: no 'r') is where worktrees live.

---

## Issue 6 — Bash/PowerShell oscillation in WF-STATS (21 PS + 10 Bash = 31 shell calls)

**Agent:** WF-STATS  
**Waste:** ~10 redundant calls from cross-tool retry pattern

### What happened

WF-STATS oscillated heavily between Bash and PowerShell when commands didn't produce expected output. Since the prompt said nothing about which shell to use, the agent picked whichever felt appropriate per-turn, and when output seemed wrong it retried with the other shell.

### Fix applied

All worktree prompts now include a single directive in the SHARED context block:

> **Shell:** Use PowerShell for ALL commands. Never use the Bash tool. This is a Windows environment.

---

## Issue 7 — `app/page.tsx` read 3× for a one-line lint fix

**Agent:** validate-and-pr  
**Waste:** 2 Read calls

### What happened

The agent needed to change `Date.now()` → `new Date().getTime()` in one file. It read the file three times before making the edit — once to understand it, once to locate the exact line, once more before finally editing.

This is partly a symptom of Issue 2 (the lint loop produced uncertain output, so the agent over-verified).

No dedicated fix; addressed by Issues 1 and 2 above reducing the overall confusion state.

---

## Summary

| Issue | Tool calls wasted | Fix |
|-------|------------------|-----|
| `.env.local` missing from worktrees → dev server startup spiral | ~60 | Explicit copy step in each agent prompt |
| Test/lint retried 3–4× without new failures | ~8 | "Run once" + "PowerShell only" directive in validate-and-pr |
| `PlayerInsights.tsx` not pre-fetched; read 10× across 2 agents | ~8 | Added to Phase 2 pre-fetch list |
| Chrome DevTools schema re-fetched 2–4× per agent | ~8 | Load-once instruction at top of each prompt |
| `.claire` typo → failed shell calls | ~4 | "Never type worktree path manually" instruction |
| Bash/PowerShell oscillation | ~10 | "PowerShell only" directive in SHARED context |

**Highest-leverage fix:** `.env.local` copy step. Alone it would have eliminated ~60 of the ~98 wasted calls and removed all the multi-sleep startup loops.

---

## What worked well

- The pre-fetch phase genuinely helped. 9 shared files read once, embedded in all 4 agent prompts. Each agent skipped those reads entirely.
- Grouping by file conflict worked perfectly. The only merge conflict was `AppNavigationMenu.tsx` (both leaderboard and stats added nav entries), and it resolved cleanly.
- WF-TOURNAMENT finished in 87 turns with only 32 tool calls — a clean run with no flailing. It's a useful baseline for what a well-scoped agent looks like.
- Chrome DevTools validation was genuinely useful for catching layout issues at 375px that tests can't catch.
