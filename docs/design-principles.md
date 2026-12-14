# Design principles

What good looks like in PongHub, and how an agent checks it.
[`design-rubric.md`](design-rubric.md) lists the owner's corrections: what not to do.
This file adds what to aim for. It draws on current dashboard practice and on what
research says an AI reviewer can judge reliably, and it records the owner's
decisions of 2026-11-30. When the two files disagree, the rubric wins.
Tokens, fonts and colours are in [`client/THEME.md`](../client/THEME.md).

The designer agent applies this file with Impeccable (`/impeccable critique`,
`.claude/skills/impeccable/`), which also reads [`PRODUCT.md`](../PRODUCT.md).
The owner's decisions here win over its suggestions.

## How an agent looks at the UI

Recent studies of AI design critique agree on one thing: open-ended taste judgments
from a screenshot are unreliable. Models favour whichever option they see first,
miss small defects and give confident advice nobody can act on (PerceptUI, UXBench).
Critique works when it names a rule, checks it against something measurable and
then loops: fix, capture again, compare (FigmaEval, digitalapplied). PongHub
therefore looks at its UI in three layers, cheapest and most certain first:

| Layer | Tool | What it catches | Blocks a PR |
|-------|------|-----------------|-------------|
| Layout checks | `pnpm test:layout` (`tests/design/layout.spec.ts`) | Things that are wrong at any taste: content past the screen edge, clipped or spilling text, overlapping text, tap targets under 24px | Yes (CI and `pnpm verify`) |
| Measurements | `pnpm design:shots` → `summary.md` and per-shot `.json` | Things that are usually wrong: proportional digits in numbers, needless decimals, off-grid spacing, too many text styles, unlabelled icons | No: advisories for judgment |
| Screenshots | `pnpm design:shots` → PNGs and `index.html` | Hierarchy, rhythm, balance, whether the page answers its question | No: designer findings |
| Design critique | `/impeccable critique <page>` (and `audit`, `polish`) | Heuristic score out of 40, the detector's anti-patterns in the browser, persona red flags, findings with fixes | No: designer findings, the standard review since #320 |

Every check runs on five displays (320, 390, 768, 1280 and 1920px wide) and
three datasets (`scripts/seed-data.mjs`):

- `office`: the normal league.
- `stress`: awkward real data, such as a 35-letter name, diacritics, 2-letter
  names, 40 players, deuce scores, a player with no matches and one with exactly one.
- `empty`: no players and no matches.

A layout that only holds with nice data is broken.

## Owner decisions (2026-11-30)

| Topic | Decision | Measured by |
|-------|----------|-------------|
| Density | Dense on desktop, roomy on phone: tight tables at 1280px+, generous spacing and touch room on phones | screenshots |
| Numbers | Tabular digits, numeric table columns right-aligned, no decimals that say nothing ("75%", not "75.0%") | `proportional-digits`, `numeric-alignment`, `needless-decimal` |
| Tables on phones | Drop secondary columns. Don't scroll sideways. Rank, player and the key number stay; the rest moves to the player page or a disclosure | `horizontal-scroll`, `scrolls-sideways` |
| Indicators (streak flames, rank arrows, tier badges) | A tooltip for pointer users and an accessible label for screen readers, on every one | `icons` metric |
| Gating | Layout checks block a PR. Designer findings are advice | CI |
| Tap targets | Under 24px fails (WCAG 2.2 SC 2.5.8). Under 44px is flagged on touch screens (Apple HIG, Material) | axe `target-size`, `small-target` |
| Wide screens | Cap content at about 1200–1280px and centre it | `wide-content` |
| Headings | Keep the all-caps condensed display headings (`font-display`) | screenshots |

## Principles

1. **Each page answers one question first.**
   - The Leaderboard answers "who's on top", the match form "record this match",
     and History "what happened".
   - The answer is the first thing on the screen at every width.
   - Everything else is secondary: smaller, lower down or behind a disclosure.
     This is decision-centric layout and progressive disclosure (think.design,
     uxmagic, artofstyleframe).
2. **Density with a purpose.**
   - Desktop users scan and compare, so rows stay tight and columns many.
   - Phone users check one thing with a thumb, so they get fewer columns, taller
     rows and room to tap.
   - Don't add whitespace for its own sake on desktop, or cram on phones.
3. **Numbers are for comparing.**
   - Digits are tabular so a column of ratings lines up. `font-stats` is monospace,
     so it's tabular already. Elsewhere use `tabular-nums`.
   - Numeric columns align right.
   - Decimals appear only when they distinguish values that would otherwise look
     equal.
   - Stat numbers aren't bold (rubric §2.2).
4. **Spacing sits on a 4px grid. Layout rhythm uses 8px steps.**
   - Tailwind's scale is in 4px units, so `p-1.5` (6px) and arbitrary values are
     the exceptions to justify.
   - Line heights land on multiples of 4px.
5. **Few text styles.**
   - A page uses a small set of size/weight combinations, about six.
   - More than that usually means one-off tweaks. `summary.md` counts them per page.
   - No text under 12px except the secondary glyphs in rubric §2.3.
   - Prose lines stay under about 90 characters.
6. **Contrast follows WCAG 2.2 AA:** 4.5:1 for body text, 3:1 for large text and
   UI parts. Tokens in THEME.md are built for this, so raw colours are the usual
   cause of failures (pa11y and axe check it).
7. **Real data never breaks the layout.**
   - Long names wrap (`break-words`) or truncate with an ellipsis, and the full
     name stays available.
   - An ellipsis is a choice the designer accepts. Text cut off without one is a bug.
   - Empty and one-match states follow rubric §6.
8. **No decoration.**
   - No glassmorphism, gradient filler, decorative charts or hero art: 2026
     dashboard writing calls these out as noise (fuselabcreative, uxmagic).
   - A chart earns its place by answering a question a table answers worse.
   - See rubric §1.3 and §7.
9. **Consistency beats novelty.**
   - The same thing looks the same on every page: one card style, one table style,
     one radius set, and the same label for the same action (rubric §4).
   - `summary.md` lists radii and colours per page, so drift shows.
10. **Phone first, then check wide.**
    - A layout is checked at 320px (the smallest phone still in use) and at 1920px.
    - Above about 1280px, content stops growing and centres.

## Mobile first (owner direction 2026-11-30)

Most people open PongHub on a phone beside the table. Design at 390px first, and
let `sm:` (640), `md:` (768) and `lg:` (1024) add room. Unprefixed classes are
the phone layout. Check every change at 320px and 1920px.

1. **App shell.**
   - Below `lg`, use a compact top bar: about 56px, logo left, sign-in or account
     right (#184).
   - Below `lg`, add a fixed bottom tab bar with five tabs: Leaderboard, History,
     Record (the primary action, centre, filled), Tournaments, More.
   - More opens a sheet with Players, Insights, Compare and Hall of Fame. It
     respects `env(safe-area-inset-bottom)`, and page content gets bottom padding
     so the bar never covers it.
   - From `lg`, use the top nav, with no descriptions under the items (rubric §1.2).
2. **Page.**
   - The heading is `font-display`, `text-4xl` on phones up to `lg:text-6xl`, all
     caps (owner decision).
   - Gutters are 16px on phones, 24px at `sm` and 32px at `lg`. Content is capped
     at `max-w-6xl` and centred.
3. **No card around the page on phones.** Content sits on the page background.
   Cards are for discrete things: a match, a player, a group. Never nest a card
   in a card. Each level of nesting eats 32px of a 390px screen. From `md`, a
   panel may get a card when it groups a section.
4. **Lists before tables on phones.**
   - A row is at least 56px tall: primary text 16px, secondary 14px muted, the
     number right-aligned.
   - A table keeps at most four columns on a phone. Secondary columns are
     `hidden sm:table-cell` (owner decision).
   - Row actions sit in one 44px overflow button or a swipe-free menu, not three
     buttons per row.
5. **Numbers.**
   - Numbers use `font-stats` (tabular already) and are right-aligned in columns.
   - Percentages are whole numbers: "75%". A decimal is allowed only where values
     would otherwise tie.
   - ELO is an integer.
6. **Touch.**
   - Every control is at least 44×44px below `lg` (`h-11`, `size-11`). It may be
     denser from `lg`.
   - Inputs use 16px text on phones (iOS zooms on smaller), left-aligned
     placeholders, and a height of 44–48px.
7. **One primary action per screen.** On a phone it spans the full width at the
   end of the form. Keyboard hints (←/→, Space, Enter) show only for a fine
   pointer: `hidden pointer-fine:flex` or an equivalent media query.
8. **Dialogs on phones.**
   - Full width with 16px margins, or a bottom sheet, with the primary button
     reachable by thumb.
   - Long content scrolls inside the dialog, never the page behind it.
   - Lists that grow (participants, players) grow downwards inside a scroll area.
     They never shrink their items.
9. **Real data.**
   - Names in rows are `min-w-0 truncate`, with the full name in `title`.
   - Headings `break-words`.
   - Nothing depends on a name being short.
10. **Wide screens are a bonus, not the design.**
    - At `lg+`, use the extra room for side-by-side panels (a table and its
      detail).
    - Don't stretch a phone column to 1100px. Cap rows and forms at a readable
      width (`max-w-xl` for forms).

## Keyboard (owner direction 2026-12-11, #296)

The owner and most players use the keyboard. Every main flow works with plain
browser tabbing, and `tests/e2e/keyboard-*.spec.ts` drive them with keys only.

1. **Tab follows reading order** through every field, scores included. Row by
   row in a two-column form: both players, then both scores. A control that
   duplicates a key (the score steppers' + and −) can stay out of the tab order.
2. **Enter moves forward:** it picks the highlighted option, submits the step,
   or presses the focused button. Shortcuts that cover the whole page (the
   record form's Enter, ←/→, Space) leave dialogs and their fields alone.
3. **Focus is never lost to `<body>`.** When a dialog, menu or inline edit
   closes, focus goes back to what opened it. If that's gone, it goes to the
   nearest replacement: the same match's card, or the next row after a delete.
   After a save that leaves a dialog open, focus goes to its next action (Done).
4. **Escape closes** dialogs and inline edits without saving.
5. **A radio group is one Tab stop;** the arrow keys move the choice.
6. **Focus is visible:** buttons and links get `focus-visible:ring-2 ring-ring`,
   fields `focus:border-ring focus:ring-1 focus:ring-ring`. Never a border
   colour change alone.
7. **Focus is never hidden** under the sticky header or the phone's tab bar.
   `html` has `scroll-padding` for both (`app/globals.css`), so the browser
   scrolls a focused element clear of them. A fixed or sticky bar that's added
   later updates those values (#310).
8. **Skip to content** is the first Tab stop on every page (`components/shell/SkipLink.tsx`).
   It shows on focus and moves focus to the page, past the header and its nav (#310).

## Reading the measurements

Violations fail `pnpm test:layout`. A violation on a known bug is listed in
`KNOWN_BUGS` in `layout.spec.ts` with its issue; the PR that fixes it removes the
entry.

| Check | Means | Fix |
|-------|-------|-----|
| `beyond-viewport` | An element sticks out past the screen edge, and no scroll container holds it | Let it shrink (`min-w-0`), wrap or truncate |
| `horizontal-scroll` | The page is wider than the screen (WCAG 1.4.10 reflow). The detail names the widest elements | Find the element named and fix it as above. A table drops columns on phones |
| `text-spill` | Text runs out of its own box, usually one long word | `break-words`, or `truncate` with the full text in a tooltip |
| `clipped-text` | Text is cut off by `overflow: hidden` with no ellipsis | Add `truncate` / `line-clamp-*`, or give it room |
| `overlap` | Two pieces of text or controls cover each other. Content scrolling under the sticky header or the tab bar only counts at that bar's end of the page, so the check also runs scrolled to the bottom | Fix the layout. Don't change z-index. Covered by the tab bar: the page lost the shell's bottom padding |
| axe `target-size` | A control is smaller than 24×24px with no spacing around it | Bigger hit area (`min-h-6 min-w-6`, padding) |

Advisories and metrics are in `summary.md` and the `.json` next to each image.
They're prompts to look, not verdicts.

| Advisory | Look for |
|----------|----------|
| `truncated` | Is the ellipsis acceptable here, and is the full text reachable? |
| `small-target` | Under 44px on a touch screen. Fine for dense secondary links, not for a primary action |
| `scrolls-sideways` | A container scrolls horizontally. On phones, should it drop columns instead? |
| `small-text` | Under 12px. Only secondary glyphs (rubric §2.3) |
| `proportional-digits`, `numeric-alignment`, `needless-decimal` | The number rules above |
| `long-lines` | Prose over ~90 characters a line. Cap the width |
| `wide-content` | Content wider than ~1320px on a wide screen. Cap and centre it |

| Metric | Look for |
|--------|----------|
| Text styles | More than about six on one page |
| Spacing off the 4px grid | Many uses of one odd value usually mean one component to fix |
| Text colours, backgrounds, radii | Drift between pages that should match |
| Icons without name or tooltip | Each indicator needs both (owner decision) |

## Sources

- PerceptUI: LLM agents as human-aligned synthetic users for UI/UX evaluation (arXiv 2606.05697, 2026): position bias and unreliable open-ended judgments. https://arxiv.org/abs/2606.05697
- UXBench: measuring the actionability of LLM-generated UX critiques (arXiv 2606.16262, 2026): critique grounded in interaction and specific evidence is actionable, generic advice isn't. https://arxiv.org/abs/2606.16262
- FigmaEval: a benchmark for AI agents in professional UI design (arXiv 2611.32321, 2026): expert rubrics, locate-and-repair loops. https://arxiv.org/abs/2611.32321
- Do LLMs need to see everything? Screentext vs screenshots (arXiv 2604.17817, 2026): structured page data beats pixels for many checks. https://arxiv.org/abs/2604.17817
- Screenshot-driven UI development with vision models (digitalapplied, 2026): deterministic capture, crops for resolution, DOM checks, the fix–recapture–diff loop. https://www.digitalapplied.com/blog/screenshot-driven-ui-development-vision-models-2026
- Design Agent: measurable design rules for agents (8pt grid, line-height multiples, contrast). https://design-agent.dev/
- Dashboard UI trends 2026 (uxmagic). https://uxmagic.ai/blog/dashboard-ui-trends-2026
- Dashboard design in 2026: dos and don'ts (think.design). https://think.design/blog/dashboard-design-in-2026-dos-and-donts/
- Top dashboard design trends (Fuselab Creative). https://fuselabcreative.com/top-dashboard-design-trends-2025/
- Dashboard design patterns for web apps (Art of Styleframe). https://artofstyleframe.com/blog/dashboard-design-patterns-web-apps/
- WCAG 2.2: SC 1.4.3 contrast, 1.4.10 reflow, 2.5.8 target size (minimum). https://www.w3.org/TR/WCAG22/
