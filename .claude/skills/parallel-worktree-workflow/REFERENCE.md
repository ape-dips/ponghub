# Parallel Worktree Workflow — Reference

## Full workflow script template

```js
export const meta = {
  name: 'my-features',
  description: 'Implement N features via parallel worktree workflows',
  phases: [
    { title: 'Branch setup' },
    { title: 'Pre-fetch context' },
    { title: 'Implement features' },
    { title: 'Merge branches' },
    { title: 'Validate & PR' },
  ],
}

const ROOT = 'C:\\Users\\Aksel\\ponghub'
const cb = (lang, code) => '```' + lang + '\n' + code + '\n' + '```'

// ── Phase 1 ──────────────────────────────────────────────────────────────────
phase('Branch setup')
await agent(
  'Run in order from ' + ROOT + ':\n' +
  '1. git fetch origin\n' +
  '2. git pull origin main\n' +
  '3. git checkout -b feat/my-feature (or checkout if exists + merge origin/main)\n' +
  '4. git branch --show-current\n' +
  'Report current branch and latest commit hash.',
  { label: 'branch-setup' }
)

// ── Phase 2 ──────────────────────────────────────────────────────────────────
phase('Pre-fetch context')
log('Reading shared files in parallel...')

const sharedFiles = await parallel([
  // Add one agent per shared file. Return ONLY verbatim content, no commentary.
  () => agent('Read C:\\path\\to\\lib\\types.ts and return its complete verbatim content.', { label: 'ctx-types' }),
  () => agent('Read C:\\path\\to\\lib\\playerStats.ts and return its complete verbatim content.', { label: 'ctx-playerStats' }),
  // ... one per shared file
])

const [types, playerStats /*, ...rest */] = sharedFiles

// Build shared context block injected into every agent prompt
const SHARED = [
  '## SHELL RULES',
  'Use PowerShell for ALL commands. Never use the Bash tool.',
  '',
  '## ENV SETUP',
  'Your worktree has no .env.local. Before first pnpm dev:',
  '  Copy-Item C:\\path\\to\\client\\.env.local -Destination .\\client\\.env.local -Force',
  '',
  '## CHROME DEVTOOLS — load once at start',
  'ToolSearch query: "select:mcp__plugin_chrome-devtools-mcp_chrome-devtools__navigate_page,mcp__plugin_chrome-devtools-mcp_chrome-devtools__take_screenshot,mcp__plugin_chrome-devtools-mcp_chrome-devtools__emulate,mcp__plugin_chrome-devtools-mcp_chrome-devtools__evaluate_script,mcp__plugin_chrome-devtools-mcp_chrome-devtools__list_pages"',
  '',
  '## lib/types.ts',
  cb('typescript', types),
  '',
  '## lib/playerStats.ts',
  cb('typescript', playerStats),
  // ... rest of shared files
].join('\n')

// ── Phase 3 ──────────────────────────────────────────────────────────────────
phase('Implement features')

const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    branch: { type: 'string' },
    implemented: { type: 'array', items: { type: 'string' } },
    testResults: { type: 'string' },
    chromeValidation: { type: 'string' },
    notes: { type: 'string' },
  },
  required: ['branch', 'implemented', 'testResults'],
}

const results = await parallel([
  () => agent(
    'You are implementing [features] for [project] in an isolated git worktree.\n\n' +
    SHARED + '\n\n' +
    '# Features to implement\n\n' +
    // ... feature specs ...
    '\n\n# Required steps in order\n\n' +
    '1. Copy .env.local (see ENV SETUP above)\n' +
    '2. Load Chrome DevTools tools (see CHROME DEVTOOLS above)\n' +
    '3. Implement features; run pnpm test:unit after each\n' +
    '4. Start: Start-Process ... pnpm dev -- --port 3001 ... -WindowStyle Hidden\n' +
    '5. Poll: Start-Sleep -Seconds 8; Invoke-WebRequest -Uri "http://localhost:3001" ...\n' +
    '6. Chrome DevTools: navigate, screenshot, emulate 375px, screenshot\n' +
    '7. Kill dev server\n' +
    '8. git add + commit\n' +
    '9. git branch --show-current',
    { isolation: 'worktree', label: 'wf-group-a', schema: RESULT_SCHEMA }
  ),
  // ... more parallel agents for other groups
])

const validResults = results.filter(Boolean)

// ── Phase 4 ──────────────────────────────────────────────────────────────────
phase('Merge branches')
const branches = validResults.map(r => r.branch).filter(b => b && b !== 'feat/my-feature')

await agent(
  'Merge feature branches into feat/my-feature at ' + ROOT + '.\n\n' +
  'Branches: ' + branches.join(', ') + '\n\n' +
  '1. git checkout feat/my-feature\n' +
  '2. For each branch: git merge [branch] --no-edit\n' +
  '3. Conflicts in shared files (e.g. AppNavigationMenu.tsx): keep BOTH additions\n' +
  '4. cd client && pnpm test:unit\n' +
  '5. git log --oneline -10',
  { label: 'merge-branches' }
)

// ── Phase 5 ──────────────────────────────────────────────────────────────────
phase('Validate & PR')
await agent(
  'Final validation and PR for [project] at ' + ROOT + '.\n\n' +
  'Use PowerShell for ALL commands. Never use Bash.\n\n' +
  '1. git branch --show-current (must be feat/my-feature)\n' +
  '2. cd client && pnpm test:unit   (run ONCE — do not retry if passes)\n' +
  '3. pnpm lint                      (run ONCE — fix failures if any)\n' +
  '4. Start dev server on port 3000: Start-Process ...\n' +
  '5. Chrome DevTools: sanity-check each new page/feature\n' +
  '6. Kill dev server\n' +
  '7. git push -u origin feat/my-feature\n' +
  '8. gh pr create --title "feat: ..." --base main --body "$(...)"\n\n' +
  'PR body must include ## Summary and ## Testing checklist.',
  { label: 'validate-and-pr' }
)
```

## Testing checklist template for PR body

```markdown
## Testing checklist

### Feature A — /some-route
- [ ] Route loads without error
- [ ] Core behavior works as designed
- [ ] Edge case: empty/missing data handled gracefully
- [ ] 375px viewport: layout is usable, no overflow

### Feature B — /other-route
- [ ] ...
```

## Pre-fetch sizing guide

| Files | When to pre-fetch |
|-------|------------------|
| Shared domain types | Always — every agent imports them |
| Key components touched by 2+ features | Yes |
| Existing test files (for pattern reference) | Yes — include one as a Vitest example |
| Files touched by only one workflow | No — let that agent read them |
| Very large files (>500 lines) only one agent uses | No — too expensive to embed everywhere |

## Port assignment convention

| Workflow | Port |
|----------|------|
| Main project (user's dev server) | 3000 |
| Worktree 1 | 3001 |
| Worktree 2 | 3002 |
| Worktree 3 | 3003 |
| Worktree 4 | 3004 |
| validate-and-pr | 3000 (main project dir) |
