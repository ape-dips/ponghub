---
name: parallel-worktree-workflow
description: Designs and launches parallel Claude workflows where multiple features are implemented simultaneously in isolated git worktrees, with centralized context gathering to minimize redundant file reads. Use when implementing several features at once, especially when features touch overlapping files, or when the user asks for parallel/concurrent implementation with worktrees, a feature branch, or cost-efficient multi-agent orchestration.
---

# Parallel Worktree Workflow

## What this produces

A Workflow script (`.js` file) that:
1. Creates a feature branch off synced main
2. Pre-fetches all shared files **once** in the master workflow and injects them into every sub-agent prompt
3. Launches N parallel worktree agents (each isolated to files it owns)
4. Merges branches sequentially, resolves expected conflicts
5. Runs the full test suite and creates the PR

## Step 1 — Feature → file conflict map

Before writing anything, build this table:

| Feature | Files it modifies |
|---------|------------------|
| F-A | `ComponentX.tsx`, `page.tsx` |
| F-B | `ComponentX.tsx` (conflict with F-A!) |
| F-C | `ServiceY.ts` |
| F-D | all-new files |

**Grouping rule:** Features that touch the same file MUST be in the same workflow. Features with no overlap run in parallel.

## Step 2 — Pre-fetch list

Identify every file needed by 2+ workflows. These are pre-fetched by the master workflow and embedded in every sub-agent prompt. Files needed by only one workflow are read by that agent directly.

Common candidates: `lib/types.ts`, `lib/playerStats.ts`, shared components, nav menus, test pattern examples.

## Step 3 — Workflow script structure

```js
export const meta = {
  name: 'my-workflow',
  description: '...',
  phases: [
    { title: 'Branch setup' },
    { title: 'Pre-fetch context' },
    { title: 'Implement features' },
    { title: 'Merge branches' },
    { title: 'Validate & PR' },
  ],
}

// Phase 1: branch-setup agent — git fetch, pull, checkout -b feat/...
// Phase 2: parallel() of ctx-* agents, one per shared file
// Phase 3: parallel() of worktree agents with isolation: 'worktree'
// Phase 4: merge-branches agent
// Phase 5: validate-and-pr agent
```

See [REFERENCE.md](REFERENCE.md) for the full script template with all phases wired up.

## Step 4 — Mandatory pre-flight in every agent prompt

Every worktree agent prompt MUST begin with this block (lessons from retrospective — skipping any of these causes 15–60 wasted tool calls):

```
## PRE-FLIGHT CHECKLIST (do these before writing any code)

1. SHELL: Use PowerShell for ALL commands. Never use the Bash tool. Windows environment.

2. ENV FILE: Your worktree has no .env.local (gitignored). Copy it:
   Copy-Item C:\path\to\main\client\.env.local -Destination .\client\.env.local -Force

3. CHROME DEVTOOLS: Load tools once with a single ToolSearch call:
   query: "select:mcp__plugin_chrome-devtools-mcp_chrome-devtools__navigate_page,
   mcp__plugin_chrome-devtools-mcp_chrome-devtools__take_screenshot,
   mcp__plugin_chrome-devtools-mcp_chrome-devtools__emulate,
   mcp__plugin_chrome-devtools-mcp_chrome-devtools__evaluate_script,
   mcp__plugin_chrome-devtools-mcp_chrome-devtools__list_pages"
   Do NOT call ToolSearch again.

4. WORKTREE PATH: Never type your worktree path manually — use (Get-Location).Path
   or relative paths. The worktrees dir is .claude (not .claire).
```

## Step 5 — Background dev server pattern

Include this exact pattern in prompts for Chrome DevTools validation:

```powershell
# Start dev server (replace PORT with assigned port)
Start-Process -FilePath "pwsh" -ArgumentList "-NonInteractive", "-Command", `
  "Set-Location 'C:\path\to\worktree\client'; pnpm dev -- --port PORT" -WindowStyle Hidden
# Poll until ready
Start-Sleep -Seconds 8; Invoke-WebRequest -Uri "http://localhost:PORT" -TimeoutSec 10 -UseBasicParsing
```

Assign each workflow a unique port (3001, 3002, 3003...) to avoid conflicts when running in parallel.

## Step 6 — validate-and-pr agent

```
Use PowerShell for ALL commands. Never use Bash.
Run pnpm test:unit and pnpm lint ONCE each. Do not re-run unless a specific failure needs fixing.
```

## Testing checklist in PR

Always include a per-feature manual testing checklist in the PR body. Organize by feature with checkboxes. See [REFERENCE.md](REFERENCE.md) for the checklist template.
