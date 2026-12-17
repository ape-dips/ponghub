# Agent hooks

The detail behind CLAUDE.md's Agent Hooks section. The hooks are configured in `.claude/settings.json`; the scripts live in `.claude/hooks/`.

These run automatically in every Claude Code session on this repo:

| When | What | On failure |
|------|------|------------|
| Before every Bash/PowerShell command | `guard-main.mjs` blocks merging PRs (`gh pr merge`, merge API calls), pushing to `main`, and `gh pr create/edit` with a title that isn't a conventional commit | The command is denied with what to do instead: push the branch, open a PR, leave merging to the owner. Merging is allowed only in the main checkout when the owner set `PONGHUB_ALLOW_MERGE=1` in that checkout's `.claude/settings.local.json` (`"env"`), so the orchestrator can merge green PRs; builders in linked worktrees never can, and nobody pushes to `main` |
| After each Edit/Write in `client/`, in the background (debounced 3s) | ESLint on the files edited since the last run | Claude is woken with the problems; a clean run is silent |
| Before Claude finishes a turn that changed `client/` | Typecheck, lint of changed files, and the full Vitest suite (~15–20s) | Claude keeps working. After 3 failed attempts it stops and tells the user |
| After each Edit/Write, and at session start and stop | Impeccable's design detector (`.claude/skills/impeccable/scripts/impeccable hook`): quick checks on edited UI files, a full pass on Stop, at most 5 findings (`.impeccable/config.json`) | Claude is shown the findings; per-machine consent and overrides go in `.impeccable/config.local.json` (gitignored) |
| After each edit, **opt-in** | Full Vitest suite in the background (debounced) | Claude is woken only if tests fail |

The opt-in per-edit tests are for cost-optimized models, which benefit from continuous feedback. Frontier models do fine with the final gate alone. Enable them per machine with `"env": { "PONGHUB_HOOK_TESTS_ON_EDIT": "1" }` in `.claude/settings.local.json`. Scripts live in `.claude/hooks/`. e2e isn't part of the hooks (it needs a server); `pnpm verify` and CI run it.

**`main` is protected by the "Protect main" ruleset** (Settings → Rules): no deleting or force-pushing, and changes land through a PR. The owner (repo admin) and deploy keys can bypass it; the daily backup (`kv-backup.yml`) pushes `data_archive/` with the `BACKUP_DEPLOY_KEY` deploy key, because a personal repo can't exempt GitHub Actions. Agents work under the owner's GitHub login, which can bypass, so the guard hook (plus `permissions.deny` for pushes to `main` in `settings.json`) is still what stops agents merging or pushing to `main`. CI isn't a required check: it's path-filtered, so a docs-only PR would wait for it forever. CI being green before a merge is enforced by agents following the rules and the owner checking.

