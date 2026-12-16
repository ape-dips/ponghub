# Working with GitHub Projects

Board: https://github.com/users/ape-dips/projects/1

Every piece of work is an issue on the board. Every PR closes an issue. Status
moves automatically wherever possible, and by hand (or by Claude) where it can't.

## Hierarchy

Personal-account repos don't have native issue types (those are org-only, and
GitHub reserves the field name "Type"), so the type is a board field called
**Work type**. The hierarchy comes from GitHub **sub-issues**. Turn on "Show
hierarchy" in a table view to see the tree.

| Work type | Size | Example | Parent |
|-----------|------|---------|--------|
| Epic | Weeks, many PRs | "Visual polish" | — |
| Feature | Days, 1–3 PRs, user-visible | "Consistent empty/loading/error states" | Epic |
| Task | Hours, exactly 1 PR | "Add empty state to History page" | Feature or Epic |
| Bug | One fix plus a regression test | "Match ids reused after delete" | Epic |
| Chore | Deps, CI, docs, no behaviour change | Dependabot PRs | Optional |

**How to split work:** if a task needs more than one PR, it's really a feature,
so split it. If a feature has only one task, collapse it into a task. Epics are
never worked on directly. They close when all their sub-issues close.

**Builder tasks are at most size M.** An agent's cost grows faster than the
size of its issue (`docs/agent-team.md`, Cost), so split L work when planning:
the API apart from the UI, polish and critique fixes apart from the feature.

## Fields

| Field | Values | Notes |
|-------|--------|-------|
| Work type | Epic · Feature · Task · Bug · Chore | See Hierarchy |
| Status | Backlog → Ready → In progress → In review → Done | `To triage` is new and unsorted. `Ready` means fully specified and safe to hand to an agent |
| Priority | P0 (broken for users) · P1 (next up) · P2 (soon / someday) | |
| Size | XS · S · M · L · XL | Tasks are XS–M. Anything L or bigger gets split |
| Area | Ratings · Matches · Tournaments · Players/Stats · UI/Design · A11y · Harness · Infra | Single select |
| Iteration | 2-week iterations | Only Ready/In progress items need one |
| Agent | Human · Local Claude · GH Actions Claude | Who does the work. Replaces the old `local-agent` / `ready-for-agent` labels |

## Views

1. **Board**: grouped by Status, filtered to `-work-type:Epic`. This is the daily view.
2. **Roadmap**: a table of epics with sub-issue progress, sorted by Priority.
3. **Current iteration**: `iteration:@current`, grouped by Assignee/Agent.
4. **Triage**: Status `To triage` or empty. Triage it in a local Claude Code session
5. **Bugs**: `work-type:Bug`, sorted by Priority.

## Automation

Built-in project workflows (turn these on in the UI: Project → ⋯ → Workflows):

- **Auto-add to project**: `repo:ape-dips/ponghub is:issue,pr is:open`
- **Item added** → Status `To triage`
- **Item reopened** → `Backlog`
- **Pull request merged** → `Done`
- **Item closed** → `Done`
- **Code changes requested** → `In progress`
- **Code review approved** → `In review`
- **Auto-archive**: `is:closed updated:<@today-14d`

Status changes that need a convention:

- **Starting work** → `In progress`. The person or agent who picks up the issue
  moves it (see below).
- **Opening a PR** → the linked issue moves to `In review`. A PR links its issue
  by having `Closes #N` in the body. That one line is what closes the issue and
  moves it to Done on merge.

## Conventions (humans and Claude)

- Branches: `<type>/<issue>-<slug>`, e.g. `bug/131-match-id-reuse`.
- PR body starts with `Closes #N`. Use one PR per task or bug.
- Commits reference the issue: `fix(matches): never reuse ids (#131)`.
- Before starting, assign yourself (agents: set Agent `Local Claude`) and set Status
  `In progress`.
- New work found along the way becomes a new issue under the right parent. It
  doesn't get folded into the current PR.

### Moving status from the CLI

```bash
# one-time: gh auth refresh -s project
gh project item-list 1 --owner ape-dips --format json   # find the item id
gh project field-list 1 --owner ape-dips --format json  # field + option ids
gh project item-edit --project-id <PID> --id <ITEM> --field-id <STATUS> --single-select-option-id <OPT>
```

`client/scripts/gh-status.sh <issue> "<status>"` wraps this.
