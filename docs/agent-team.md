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
| **PM** | The board. Turns ideas and bug reports into issues with acceptance criteria, splits them into one-PR tasks of at most size M, sets Priority/Size/Area and moves them to `Ready`. Decides what is next. | Opus, high | Writes code |
| **Designer** | `docs/design-rubric.md`, `docs/design-principles.md`, `client/THEME.md`, and the visual baselines. Reviews every PR that changes UI or copy with Impeccable: `/impeccable critique` on the affected pages (heuristic score, the detector in the browser, findings with fixes), checked against the principles and the rubric's designer checklist. Findings are advice. The layout checks are what block. Also reviews the `visual-diffs` images. The only role that adds `update-visual-baselines`. | Opus, high | Approves a baseline change it didn't look at |
| **Tester** | Test coverage and bug hunting. For every feature: the e2e flow (and integration test for the API) that proves it, written from the acceptance criteria rather than the implementation. Files bugs as issues plus a `KNOWN BUG` test. | Sonnet, high | Weakens a test to get green |
| **Builder** | One `Ready` issue → one PR, test first. Stops when the PR is ready. | Sonnet, high. Opus for ratings, storage, auth, concurrency or anything the PM marks hard | Takes on work outside the issue |
| **Reviewer** | Reads each PR against the Review Checklist in `CLAUDE.md` and the issue's acceptance criteria. Runs `/code-review`. Approves or requests changes. | Opus, high | Reviews its own PR |

Choose the model by what the work needs, not by role prestige: **Opus** where the hard part is judgment (taste, product trade-offs, subtle correctness, reviewing), **Sonnet** where the task is well specified and the pattern exists. Always pass the effort explicitly.

## How an issue flows

1. **PM** writes the issue: problem, acceptance criteria a tester can check, out-of-scope list. Status `Ready`. A builder task is at most size M. Split L work when planning: the API apart from the UI, polish and critique fixes apart from the feature. An agent's cost grows faster than the size of its issue (see Cost below).
2. **Builder** sets `In progress`, branches `task/<issue>-<slug>` in its own worktree, writes the failing test first (at the layer `CLAUDE.md` says), implements, runs `pnpm verify` (it includes e2e), then opens a PR (`Closes #N`) and sets `In review`. A PR opened as a draft gets only the cheap CI tier. Mark it ready once `pnpm verify` is green to start e2e and visual. Once the branch is pushed, the PR body written, `gh pr ready` run and the Status `In review`, the builder replies with the PR URL and a short summary, and **stops**. It never runs `gh pr checks --watch`: waits over 5 minutes expire the prompt cache, and fixing CI late in a long session is the most expensive work there is. The **orchestrator** (the session that started the agents) watches CI. On a failure it starts a fresh agent on the same branch with the failing log (see Wrap-up and resume below).
3. **Tester** checks the PR covers every acceptance criterion with a test that would fail without the change. Missing coverage → request changes or push the test.
4. **Designer** (PRs touching `app/`, `components/`, copy or `tests/visual/`) runs `/impeccable critique` on the pages the PR changes (on its preview or a local dev server) and posts its findings as one PR comment. An intended visual change → adds `update-visual-baselines`, reviews the regenerated images in the PR diff, approves.
5. **Reviewer** approves when the checklist holds and CI is green.
6. **Merge** follows the merge policy below.

Anything discovered along the way becomes a new issue for the PM, never extra scope in the current PR.

## Definition of done

- Every acceptance criterion has a test at the right layer, and that test failed before the change.
- CI is green (the orchestrator watches it; a builder's part ends when its PR is ready and `In review`): lint (architecture + copy rules), typecheck, unit and integration with coverage floors, e2e, axe, pa11y, visual regression, and the preview smoke test when its secret is set.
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

PRs into `main` deploy to production (`ponghub.no`). A PR merges only when all required checks are green, the reviewer has approved, and, for UI/copy, the designer has approved. Who presses merge is set by the owner: the owner, or the orchestrator once the owner turns it on in the main checkout (`PONGHUB_ALLOW_MERGE=1` in its `.claude/settings.local.json`, under `"env"`). The orchestrator merges only when every check, e2e and visual included, is green. Builders never merge. The `guard-main` hook (`.claude/hooks/guard-main.mjs`) enforces this: it denies `gh pr merge` and merge API calls everywhere except the main checkout with that setting, and pushes to `main` in every Claude Code session. GitHub's "Protect main" ruleset makes everyone else go through a PR, but the owner's login (which agents use) can bypass it, so for agents this hook and the rules above are the guard.

## Running the team (operator notes)

- Start an agent: `client/scripts/agent-worktree.sh start <issue> <slug> <opus|sonnet> <effort> <prompt-file> [base]`. Clean up after merge: `... remove <slug>` (removes the worktree and its Redis namespace). The agent is parented to the terminal that ran the script, so it shows under it in the herdr tree. If `task/<issue>-<slug>` already exists (locally or on origin), `start` resumes that branch instead of creating one, e.g. to restart a stopped agent on another machine.
- Every worktree gets its own dev port, e2e port (+1000), visual port (+2000) and Redis namespace. Redis itself is shared (`pnpm redis:up` once).
- **Cost:** most of an agent's cost is re-sending its conversation each turn. Agents start at about 55k tokens and grow to 150k or more, so cost grows faster than the issue: small tasks took 40-60 turns ($4-7), the largest 160-180 turns (about $21). Size M tasks and stopping at PR ready keep it down. There are no hard timeouts: they would leave half-finished work.
- **Watching agents:** `client/scripts/watch-agents.sh <terminal>...` (in a Monitor or a background Bash call) prints one line when an agent is done or gone, and exits when all are. herdr sometimes doesn't answer on a busy laptop, so it tries `hc get` three times before calling an agent gone. There is no budget alert.
- **Wrap-up and resume:** the agent commits and pushes what it has, opens a draft PR (or turns its PR back to draft) whose body ends with a **Where I stopped** checklist (what's done, what's left, the next step), and stops. To resume, run `agent-worktree.sh remove <slug>` (the branch stays) and then `agent-worktree.sh start <issue> <slug> …` again: it picks up the pushed branch, and the new agent starts with a fresh context from the checklist. A CI failure is handled the same way, with the failing log in the prompt file.
- **Capacity:** measured on the owner's laptop (20 threads, 32 GB, about 9-13 GB free with normal work apps open). One `pnpm verify` takes 4-5 minutes and peaks at 2-4 GB with 50-100 browser processes; the browser steps (e2e, layout checks) are almost all of it. Before the limits below, two agents verifying at once took 11-12 minutes each, peaked at 236 browser processes and left 0.7 GB free, which is what made the laptop stall in meetings; four could not fit. Now the heavy tools are capped (`docs/parallel-worktrees.md`), at most `PONGHUB_BUILD_SLOTS` (default 3) builds run at once, and every local Playwright run, verify's browser steps included, takes turns across worktrees (`PONGHUB_BROWSER_SLOTS`, default 1): two verifies at once finished in 5 and 8 minutes, peaked at 1.7 GB and left 8 GB free. **Run two agents at a time on a laptop;** more spend most of their time waiting for the browser slot. Agents edit and run targeted tests freely; it is `pnpm verify` and full Playwright runs that need the room.
- **Locked laptop:** Windows Modern Standby suspends every process once a locked laptop's screen turns off, so agents and test runs froze for whole meetings. `agent-worktree.sh start` and `pnpm verify` hold it off for as long as the agent or run lives (`scripts/keep-awake.mjs`). The screen stays on while they run; `PONGHUB_KEEP_AWAKE=0` opts out.
- **Leftover processes:** on Windows, stopping an agent or a shell leaves its dev and test servers running (hundreds of MB each, until reboot). `agent-worktree.sh remove` stops them first; for a worktree you keep, run `node client/scripts/kill-worktree-processes.mjs <worktree>`.
- **Status line:** a status line that runs `npx ccusage` reads every transcript on each refresh (3-5s, ~300 MB, one copy per Claude session). With several agents that is a few cores and GBs for a status line. Use one that reads the JSON Claude Code passes it (cost, model, context) instead.
- **Credentials:** when the Vertex/Google token expires, every agent stops with `invalid_grant`. herdr then shows them as `blocked (auth)`. After re-authenticating, resume each one with `hc send --force <t> "Continue"`.
- `experimental.agentUpgrade: false` in `next.config.ts` stops `next dev`/`next build` from exiting with an upgrade notice when an agent runs them. Security upgrades arrive as Dependabot PRs.
