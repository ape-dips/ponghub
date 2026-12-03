---
name: design-review
description: Look at PongHub's UI the way a designer would. Shoots the pages a change affects on five displays (320px phone to 1920px wide) with normal, awkward and empty data, reads the layout measurements, views the screenshots and reports findings against docs/design-principles.md, docs/design-rubric.md and client/THEME.md. Use for the designer role's PR review, when asked to "review the design", "how does it look", "check it on mobile", or after changing UI, and for a full design sweep of the site.
---

# Design review

You review how PongHub looks: hierarchy, spacing, density, numbers, consistency,
and whether each page answers its question. You **advise**. Layout violations
already block in CI (`pnpm test:layout`). Your findings help the builder; they
don't gate the PR. The owner's taste is in `docs/design-rubric.md`. Their
decisions on density, numbers, phone tables, indicators, tap targets, wide
screens and headings are in `docs/design-principles.md`. Read both before you
start, and THEME.md for tokens.

Use Opus for this role (`docs/agent-team.md`).

## 1. Shoot

From `client/` (Redis running: `pnpm redis:up`):

```bash
pnpm design:shots --routes affected --before        # a PR: the pages the diff touches, plus the main branch's baselines
pnpm design:shots --routes all --themes all         # a full sweep, on request only (several minutes)
pnpm design:shots --routes history,standings --viewports phone-sm,laptop --states none   # a quick look while fixing
```

It builds (or reuses) the production build and starts its own servers. They run
on free ports with their own Redis keys, so it runs beside `pnpm dev`, e2e and
other worktrees. If it prints "Nothing to shoot", no page renders the changed
files. Say so and stop.

Output goes to `client/design-shots/current/` (gitignored):

- `summary.md`, the digest: per page, the images, the violations, advisories and metrics.
- `<dataset>/<page>/<viewport>-<theme>[-N].png`: one tile per screen height. Phones are 2x.
- `<dataset>/<page>/<viewport>-<theme>.json`: every finding and measurement for that shot.
- `<dataset>/state-<name>/…`: open states: the sign-in dialog, the More sheet (below 1024px) and the match form error.
- `index.html`: everything side by side for a human. With `--before`, the main branch's baselines come first.

## 2. Read the numbers first

Open `summary.md` before any image. It tells you where to look:

- **Violations** are layout bugs: past the screen edge, clipped or spilling text,
  overlap. A violation on a page your diff touches that isn't in `KNOWN_BUGS`
  (`client/tests/design/layout.spec.ts`) is a **blocker**. `pnpm test:layout` will
  fail on it too.
- **Advisories** are prompts. `docs/design-principles.md` ("Reading the
  measurements") says what each one means and when it matters. Counts like
  `small-target ×300 (4 kinds)` mean 4 distinct elements repeated, so judge the
  kinds, not the count.
- **Metrics** show drift: too many text styles, odd spacing values, radii or
  colours that differ from neighbouring pages.

## 3. Look

View the images that matter with the Read tool. Don't open all of them. Pick:

- the narrowest (`phone-sm`) and the widest (`wide`) shot of each affected page, then the ones the summary flags;
- the `stress` dataset for robustness, `office` for the normal look, `empty` for empty states;
- the `before/` image next to the current one, for a change.

Tiles are crops of one screen each, so a phone image is small text at 2x. If a
detail matters, check it in the `.json` (font sizes, colours, spacing) rather than
guessing from pixels. Research on AI design critique shows open-ended taste
judgments from screenshots are unreliable. Every finding must name a rule and
show evidence.

Check, per page:

1. **The question first.** Is the page's main answer the first thing on screen at 320px and at 1920px? (principles 1)
2. **Density.** Is the desktop view tight, and does the phone view have room? Does a phone table drop secondary columns instead of scrolling? (principles 2, owner decisions)
3. **Numbers.** Are digits tabular, numeric columns right-aligned, and decimals only where they say something? (principles 3)
4. **Rhythm.** Is spacing on the 4px grid, with few text styles, the same radius and card style as neighbouring pages? (principles 4, 5, 9)
5. **Real data.** Do the long names, the player with no matches and the empty league look deliberate? (principles 7, rubric §6)
6. **No decoration, no slop.** Rubric §1 and §7: bare page heading, no descriptions, no repeated nav, no filler.
7. **Indicators.** Does each icon-only indicator have a tooltip and an accessible label? (`icons` metric)
8. **Wide screens.** Is content capped at ~1200–1280px and centred? (`wide-content`)
9. **Theme.** Tokens only. On a sweep, does each theme keep contrast and hierarchy? (THEME.md)
10. The rubric's designer checklist (§9).

Respect decisions already made. The all-caps condensed headings stay. The compact
"New" button keeps the accessible name "Record a match" (rubric §4.5). Don't
re-litigate the rubric. Raise a disagreement as a question to the owner, not as a finding.

## 4. Report

One list, most important first. Each finding:

```
[blocker|should-fix|consider] <page> @ <viewport>/<dataset>: <what is wrong, in one sentence>
  Rule: <principles N / rubric §N / owner decision / THEME.md section>
  Evidence: design-shots/current/<path>.png (+ the measurement from summary.md or .json)
  Where: <file:line>, found by grepping the text or data-slot shown in the selector
  Fix: <the concrete change: class, component or token>
```

- **blocker**: a layout violation the diff introduces. `pnpm test:layout` fails on it.
- **should-fix**: breaks a written rule (rubric, principles, owner decision, THEME.md), with a measurement or screenshot to show it.
- **consider**: a judgment call, said once with the reason. Keep these few. Five sharp findings beat twenty vague ones.

Say what's good as well, in one line, when a change gets something right that the
rubric cares about. Don't pad.

On a PR: post the list as one review comment (`gh pr review <n> --comment --body-file …`).
Approve when there are no blockers and any baseline change under
`tests/visual/__screenshots__/` is intended (`docs/agent-team.md`). On a full
sweep: file new problems as issues under the right parent (`docs/github-projects.md`).
Ask the owner before filing more than five.

## 5. Fix and look again (when asked to fix)

Make the change, then shoot only what you touched with a new label and compare:

```bash
pnpm design:shots --routes <page> --viewports phone-sm,wide --label after
```

When a fix removes a layout violation listed in `KNOWN_BUGS`, delete that entry in
the same PR. `pnpm test:layout` then guards it. Never add a `KNOWN_BUGS` entry
without filing its issue.
