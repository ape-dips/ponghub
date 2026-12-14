# Agent team playbook

PongHub is built by a team of Claude Code agents, each in its own git worktree, started with
`client/scripts/agent-worktree.sh` under herdr. The owner sets direction and is not in the loop
for individual changes. That only works if **green CI means the app works, looks right and reads
right**, and if every agent keeps it that way. This file is prepended to every agent's prompt.

Read `CLAUDE.md` first. It has the commands, testing layers, architecture rules and Review Checklist.
This file covers who does what and when work is done.

## Roles

| Role | Owns | Model | Never |
|------|------|-------|-------|
| **PM** | The board. Turns ideas and bug reports into issues with acceptance criteria, splits them into one-PR tasks, sets Priority/Size/Area and moves them to `Ready`. Decides what is next. | Opus, high | Writes code |
| **Designer** | `docs/design-rubric.md`, `docs/design-principles.md`, `client/THEME.md`, and the visual baselines. Reviews every PR that changes UI or copy with Impeccable: `/impeccable critique` on the affected pages (heuristic score, the detector in the browser, findings with fixes), checked against the principles and the rubric's designer checklist. Findings are advice. The layout checks are what block. Also reviews the `visual-diffs` images. The only role that adds `update-visual-baselines`. | Opus, high | Approves a baseline change it didn't look at |
| **Tester** | Test coverage and bug hunting. For every feature: the e2e flow (and integration test for the API) that proves it, written from the acceptance criteria rather than the implementation. Files bugs as issues plus a `KNOWN BUG` test. | Sonnet, high | Weakens a test to get green |
| **Builder** | One `Ready` issue → one PR, test first. | Sonnet, high. Opus for ratings, storage, auth, concurrency or anything the PM marks hard | Takes on work outside the issue |
| **Reviewer** | Reads each PR against the Review Checklist in `CLAUDE.md` and the issue's acceptance criteria. Runs `/code-review`. Approves or requests changes. | Opus, high | Reviews its own PR |

Choose the model by what the work needs, not by role prestige: **Opus** where the hard part is judgment (taste, product trade-offs, subtle correctness, reviewing), **Sonnet** where the task is well specified and the pattern exists. Always pass the effort explicitly.

## How an issue flows

1. **PM** writes the issue: problem, acceptance criteria a tester can check, out-of-scope list. Status `Ready`.
2. **Builder** sets `In progress`, branches `task/<issue>-<slug>` in its own worktree, writes the failing test first (at the layer `CLAUDE.md` says), implements, runs `pnpm verify` (it includes e2e), then opens a PR (`Closes #N`) and sets `In review`. A PR opened as a draft gets only the cheap CI tier. Mark it ready once `pnpm verify` is green to start e2e and visual. It watches `gh pr checks --watch` and fixes failures until green.
3. **Tester** checks the PR covers every acceptance criterion with a test that would fail without the change. Missing coverage → request changes or push the test.
4. **Designer** (PRs touching `app/`, `components/`, copy or `tests/visual/`) runs `/impeccable critique` on the pages the PR changes (on its preview or a local dev server) and posts its findings as one PR comment. An intended visual change → adds `update-visual-baselines`, reviews the regenerated images in the PR diff, approves.
5. **Reviewer** approves when the checklist holds and CI is green.
6. **Merge** follows the merge policy below.

Anything discovered along the way becomes a new issue for the PM, never extra scope in the current PR.

## Definition of done

- Every acceptance criterion has a test at the right layer, and that test failed before the change.
- CI is green: lint (architecture + copy rules), typecheck, unit and integration with coverage floors, e2e, axe, pa11y, visual regression, and the preview smoke test when its secret is set.
- No weakening (Review Checklist item 2): no new retries, skips, raised timeouts, raised `OVERSIZED` caps, loosened `maxDiffPixels`, masks over real content, or deleted assertions.
- UI and copy changes have the designer's approval. Baseline images changed only with that approval.
- Docs follow behaviour.

## Rules that keep CI trustworthy

- **A flaky test is a bug.** Find the cause (shared data, timing, dev-server reloads, machine load) and fix it. e2e has no retries on purpose.
- **Known bugs stay visible.** `it.fails` / `test.fail` titled `KNOWN BUG: #<n>`. Fixing the bug means dropping `.fails` in the same PR.
- **e2e owns its data** (`tests/e2e/support/fixtures.ts`). Never rely on seeded names or on another test's writes.
- **The rating oracle's expectations are never edited.**
- **Don't merge your own PR. Don't push to someone else's branch** unless the review asks you to.

## Merge policy

PRs into `main` deploy to production (`ponghub.no`). A PR merges only when all required checks are green, the reviewer has approved, and, for UI/copy, the designer has approved. Who presses merge is set by the owner. Until they say otherwise, agents never merge into `main`. The `guard-main` hook (`.claude/hooks/guard-main.mjs`) enforces this: it denies `gh pr merge`, merge API calls and pushes to `main` in every Claude Code session. GitHub's "Protect main" ruleset makes everyone else go through a PR, but the owner's login (which agents use) can bypass it, so for agents this hook and the rules above are the guard.

## Running the team (operator notes)

- Start an agent: `client/scripts/agent-worktree.sh start <issue> <slug> <opus|sonnet> <effort> <prompt-file> [base]`. Clean up after merge: `... remove <slug>` (removes the worktree and its Redis namespace). The agent is parented to the terminal that ran the script, so it shows under it in the herdr tree. If `task/<issue>-<slug>` already exists (locally or on origin), `start` resumes that branch instead of creating one, e.g. to restart a stopped agent on another machine.
- Every worktree gets its own dev port, e2e port (+1000), visual port (+2000) and Redis namespace. Redis itself is shared (`pnpm redis:up` once).
- **Capacity:** measured on the owner's laptop (20 threads, 32 GB, about 9-13 GB free with normal work apps open). One `pnpm verify` takes 4-5 minutes and peaks at 2-4 GB with 50-100 browser processes; the browser steps (e2e, layout checks) are almost all of it. Before the limits below, two agents verifying at once took 11-12 minutes each, peaked at 236 browser processes and left 0.7 GB free, which is what made the laptop stall in meetings; four could not fit. Now the heavy tools are capped (CLAUDE.md, Parallel worktrees), at most `PONGHUB_BUILD_SLOTS` (default 3) builds run at once, and verify's browser steps take turns across worktrees (`PONGHUB_BROWSER_SLOTS`, default 1): two verifies at once finished in 5 and 8 minutes, peaked at 1.7 GB and left 8 GB free. **Run two agents at a time on a laptop;** more spend most of their time waiting for the browser slot. Agents edit and run targeted tests freely; it is `pnpm verify` and full Playwright runs that need the room.
- **Locked laptop:** Windows Modern Standby suspends every process once a locked laptop's screen turns off, so agents and test runs froze for whole meetings. `agent-worktree.sh start` and `pnpm verify` hold it off for as long as the agent or run lives (`scripts/keep-awake.mjs`). The screen stays on while they run; `PONGHUB_KEEP_AWAKE=0` opts out.
- **Leftover processes:** on Windows, stopping an agent or a shell leaves its dev and test servers running (hundreds of MB each, until reboot). `agent-worktree.sh remove` stops them first; for a worktree you keep, run `node client/scripts/kill-worktree-processes.mjs <worktree>`.
- **Status line:** a status line that runs `npx ccusage` reads every transcript on each refresh (3-5s, ~300 MB, one copy per Claude session). With several agents that is a few cores and GBs for a status line. Use one that reads the JSON Claude Code passes it (cost, model, context) instead.
- **Credentials:** when the Vertex/Google token expires, every agent stops with `invalid_grant`. herdr then shows them as `blocked (auth)`. After re-authenticating, resume each one with `hc send --force <t> "Continue"`.
- `experimental.agentUpgrade: false` in `next.config.ts` stops `next dev`/`next build` from exiting with an upgrade notice when an agent runs them. Security upgrades arrive as Dependabot PRs.
