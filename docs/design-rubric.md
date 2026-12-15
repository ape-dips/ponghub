# Design rubric

The owner's taste, written down so agents can check their own work. The
"designer" agent reviews UI changes against this file, and so does every
reviewer (CLAUDE.md, Review Checklist).

Most rules come from the owner's past corrections, cited by commit or issue.
Rules marked **[lint]** are enforced by `ponghub/ui-copy` (`client/eslint-rules/ui-copy.mjs`),
which runs in `pnpm lint`, in CI and in the post-edit hook. Everything else is
for review.

Colour, fonts and tokens live in [`client/THEME.md`](../client/THEME.md). The
domain glossary lives in [`CONTEXT.md`](../CONTEXT.md). This file doesn't repeat
either one.
[`design-principles.md`](design-principles.md) says what to aim for: the owner's
decisions on density, numbers and phone layouts, and how the layout checks and
design shots measure them.

## 1. Layout

1. **The page heading is the page name.** Use `PageWrapper title="…"` for the `<h1>`.
   Don't add a small uppercase eyebrow label, a slogan heading or a tagline above or below it.
   - Before: an eyebrow "Every rally logged so far" with "Review past clashes, update mistakes, or clean up results." under it.
   - After: "Match History" (PR #6, 0db8b76).
   - Removed in the same pass: "Manage the roster / Add new challengers, fix typos, or retire folks who never play."
     and "Deep dive on rivalries / Surface nemeses, streaks, and rating swings for every ping-pong warrior."
2. **No page descriptions.** The page name and its content explain the page.
   - PR #7 (5487272, "Removed description stuff") deleted `description="View and analyze past matches"`,
     `"Current season rankings and player statistics"` and `"Manage players and view their information"`.
3. **No decoration that carries no information.** No gradient placeholder boxes, looping animations or hero illustrations.
   - PR #3 (7ea07b8) deleted a `bg-linear-to-br from-zinc-200 via-white to-zinc-300` block and a `PingPongAnimation`.
4. **Don't repeat the navigation inside a page.** No "Leaderboard →" or "Manage players →" pills.
   The header nav already has them (PR #3, 7ea07b8).
5. **Show each message once.** An empty state appears in one place, not inline and again in a card
   (#42 → d5cba9d removed the second "No tournaments yet.").
6. **Every page has a visible `<h1>` and its own `<title>`** (#40 → 76c6026). Bug #180 tracks the one page missing its h1.
7. **A control that works looks like it works.** Don't style an enabled button as disabled to hint at auth.
   - e7c1621 removed `opacity-50 cursor-not-allowed` and `aria-disabled` from the New button: "the locked state was misleading".
   - Clicking it opens the sign-in dialog instead.
8. **One page padding.** Use `px-4` on page content. Cards sit inside `PageWrapper` so their edges line up with the table (5240c61, 15daa27).
9. **Check at phone width.** Tables tighten from `p-6`/`px-3` to `p-3 sm:p-6`/`px-2 sm:px-3`
   so the leaderboard fits an iPhone 15 (#77 → 526edf4).

## 2. Typography

1. Fonts follow THEME.md. `font-display` is for page titles and rank numbers, `font-stats` for numbers, `font-sans` for everything else.
2. **Stat numbers are not bold.**
   - Before: `font-stats font-semibold`. After: `font-stats`.
   - "easier to read on dark bg" (PR #60, c2285e7).
3. **Secondary glyphs are small.** Rank-change arrows are `text-[8px]` next to `text-[10px]` digits (8a0353d).
   Indicators support the number; they don't compete with it.

## 3. Colour and icons

1. **Tokens only.** No raw `oklch()`, `#hex` or `bg-zinc-*` (THEME.md, "What never to write").
2. **Reuse the colour that's already there.** If a menu's text should look like the leaderboard's, use the same semantic class.
   - "I want it to use the same color as the text used on leaderboard" (#61 → 541e1d9).
   - That fix replaced `dark:focus:bg-zinc-800` with tokens.
3. **Coloured text and icons use `text-highlight`, not `text-primary`.** `primary` is a fill colour (THEME.md).
4. **Icons, not emoji.** **[lint]** Use a `lucide-react` icon (or the `react-icons` set already in use) with `aria-hidden="true"`.
   - Before: `🔥` with `aria-label="On a hot streak"`. After: `<FaFireFlameSimple aria-hidden="true" />` (9295aee), since #310 lucide `Flame`: at 16px the simple flame read as a water drop.
   - This PR: the Hall of Fame cards (`🏆 📈 💥 🔥 🏓 ⚡ 😤`), "😈 Nemesis", "🎯 Favourite Victim",
     the ⚡ Rematch link and the 🏆 tournament winner now use lucide icons or no icon.

## 4. Language and terminology

1. **The UI is English.** **[lint]** No Norwegian in the app (`<html lang="en">`). Chat with the owner can be Norwegian; the product can't. The one exception is the tournament on a TV (`/tournament/<id>/display`): it hangs on the office wall, so it is Norwegian (`lang="nb"`, the owner's wording in `components/tournament/copy.tsx`, decided 2026-12-09). The lint allows Norwegian there only.
2. **One word per concept.** CONTEXT.md is the glossary. The lint catches the common slips:

   | Write | Not | Lint |
   |-------|-----|------|
   | PongHub | Ponghub, Pong Hub | [lint] |
   | Leaderboard | Standings | [lint] |
   | match, record a match | game, log a match, "matches logged" | [lint] |
   | head-to-head (hyphenated) | matchup, head to head | [lint] |
   | ELO (the number, all caps), rating (in prose) | MMR, Elo | [lint] |
   | season (a time period with its own ratings) | period | review |
   | league (a set of players who record matches together, behind the accounts toggle) | group (only a tournament has groups) | [lint] |
   | placement | provisional, calibration | [lint] |
   | Sign in / Sign out | log in, login, log out | [lint] |
   | Insights (a player's analytics page) | Stats, analytics, profile | review |
   | Roster | player list, directory | review |

   - "Stats" → "Insights" in the nav, so the label matches the page (#44 → 3976737).
   - This PR: "Most Played Matchup" → "Most Played Head-to-Head", "Matches logged" → "Matches played",
     "sorted by games played" → "sorted by matches played", "Login failed" → "Could not sign in".
   - #323: groups became leagues ("Switch group" → "switch league", "Only group admins can do that" → "Only league admins can do that"). Tournament files may still say group, for the groups stage.
3. **Page titles are `<Page> | PongHub`.** **[lint]** for the separator. This PR fixed "Hall of Fame — PongHub" and "Leaderboard | Ponghub".
4. **Casing.** Page names (nav items, the `<h1>`, `<title>`) are Title Case because they are names:
   "Match History", "Record Match". Everything else is sentence case: section headings, card and dialog titles, buttons, labels.
   Examples: "Match history", "Win rate", "Display settings", "Hide inactive players".
   Not lint-enforced.
5. **One action, one label.** Call the same action the same thing everywhere.
   Recording a match is "Record match", and it has one entry point: the header's Record match (desktop) and the Record tab (phone), both to the `/match` page. The Leaderboard's separate "New" button and its pop-up were removed as a second way to do the same thing.

## 5. Tone of voice

Short, plain and factual, like a scoreboard. Say what is, or what to do.

1. **No exclamation marks.** **[lint]** "Match recorded", not "Match recorded!".
2. **Plain imperatives, no "please" or "sorry".** **[lint]** "Enter a name before adding" (`PlayerManager`), not "Please enter a name".
3. **No "successfully".** **[lint]** "Match removed", "Tournament deleted".
4. **No marketing words or gamified filler.** **[lint]** for the word list in §7.
   - Before: "Record a few games to unlock the trendline."
   - After: "Not enough matches yet to chart rating movement." (this PR)
   - Before: "Deep dive into ELO trends and head-to-heads." After: "ELO trends and head-to-head records." (this PR)
5. **No cute asides.** Copy states facts.
   - This PR removed "You've yet to find an answer" and "Yet to beat you" from the Nemesis and Favourite Victim cards.
   - "Yet to beat you" was also false whenever that player had beaten you.
6. **Placeholders are hints, not actions,** and end with "…".
   - Before: the combobox showed "Clear selection" as its value, and "Search players...".
   - After: "Search player…" (#43 → 0ac851e).

## 6. Empty, loading and error states

| State | Pattern | Example |
|-------|---------|---------|
| Empty | "No <things> yet." Add one next step only if the user can take it here. | "No matches recorded yet." · "Sign in to record match results." |
| Loading | "<Verb>ing…" with the ellipsis character **[lint]** | "Saving…" · "Signing in…" · "Loading head-to-head stats…" |
| Error | "Could not <action>" **[lint]**, with the server's reason in the toast description | "Could not delete tournament" · "Could not record match" |

- Before: "No matches recorded yet. Log a game to see it appear here instantly." After: "No matches recorded yet." (this PR)
- Before: "Failed to delete tournament", "Something went wrong". After: "Could not delete tournament".
  The lint also reads `new Error("…")` messages, since `error.message` ends up in toasts.
- **In a dialog's form, the reason goes under the field at fault, not in a toast.** An open dialog hides the
  toaster from screen readers, and the user's focus is in the form. The field gets `aria-invalid`, focus moves
  to it, and the reason shows below it in `text-destructive` with `role="alert"` (`components/auth/FieldError.tsx`).
  A reason about no single field (too many attempts) shows the same way above the buttons. Nothing that can
  hold focus is disabled while the form submits, or focus falls to `<body>` (#298).

## 7. Banned patterns (AI slop)

Every row is **[lint]** unless marked review.

| Pattern | Instead |
|---------|---------|
| Emoji in any UI string | lucide-react icon, `aria-hidden="true"` |
| `!` at the end of a phrase | full stop or nothing |
| `...` | `…` |
| Oops, whoops, uh-oh, yay, woohoo, hooray | say what happened |
| "Something went wrong" | "Could not <action>" |
| "Failed to …" | "Could not …" |
| please, sorry | plain imperative |
| successfully | drop it |
| seamless, effortless, unleash, supercharge, elevate, game-changer, delightful, magic, awesome, amazing, blazing, deep dive, unlock | describe what it does |
| let's, hang tight, you're all set, welcome to | drop it |
| Eyebrow label + slogan + tagline around a heading (review) | the page name |
| Page descriptions and subtitles (review) | nothing |
| Gradient or animated filler (review) | nothing |
| Pills or links that repeat the nav (review) | nothing |
| Personality copy ("ping-pong warrior", "bragging rights", "battle") (review) | the domain word: player, match |

## 8. The lint

`ponghub/ui-copy` checks `.tsx` files in `client/app/` and `client/components/`, except vendored `components/ui/`. It reads:

- JSX text
- the attributes `aria-label`, `title`, `placeholder`, `alt`, `label` and `description`
- the object properties `title`, `label`, `description`, `message` and `placeholder` (this covers `metadata` titles)
- `toast(...)` calls
- `new Error(...)` messages
- emoji in any string

Messages say what to write instead. If it flags something, rewrite the copy.
If a string really must break a rule (a player's name, say), use `// eslint-disable-next-line ponghub/ui-copy -- <reason>`.
The Review Checklist questions every disable without a reason.

To add a rule, add a `[pattern, message]` pair to `RULES` and a case to `client/tests/unit/uiCopyLint.test.ts`. Then fix or file every existing hit in the same PR.

## 9. Designer review checklist

For a PR that touches UI, check:

- [ ] Headings are bare page names. No eyebrow labels, taglines, page descriptions or decoration (§1, §7)
- [ ] Nothing repeats the nav or shows the same message twice (§1.4, §1.5)
- [ ] Works at phone width. Padding matches neighbouring pages (§1.8, §1.9)
- [ ] Numbers use `font-stats` and aren't bold. Colours are tokens, and coloured text uses `text-highlight` (§2, §3)
- [ ] Words match the glossary, casing follows §4.4, and the same action has the same label (§4)
- [ ] Empty, loading and error copy follows the §6 patterns
- [ ] Copy reads like a scoreboard, not a landing page (§5)
