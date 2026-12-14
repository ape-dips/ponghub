# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Players in a table tennis league**, most of them colleagues in one office today. They open PongHub on a phone beside the table, right after a match, to record the result and see where they stand. Most of them prefer the keyboard on a laptop.
- **Whoever runs the league or a tournament**: they add players, set up seasons and tournaments, and fix mistakes.
- **Spectators**: the tournament runs on a TV by the table (`/tournament/<id>/display`), and a tablet on the wall records matches by voice (`/match/voice`).

PongHub is meant to be **open to any league**: a club, a workplace or a group of friends starts its own league (a group) with its own players, ratings, seasons and tournaments, and joins with an invite code. The office league is the first one (owner, 2026-12-11).

## Product Purpose

Record table tennis matches in seconds and turn them into fair ratings, standings and tournaments. Success: every match gets recorded because it's faster than not bothering, and players trust the leaderboard.

## Positioning

The ratings are open and fair: an ELO variant recalculated from the full match history on every read, never stored or hand-edited, with the rules explained in plain language (`docs/how-it-works.md`), so anyone can see nobody gets special treatment. Recording is built for the moment after a match, by phone, keyboard or voice.

## Operating Context

- Phones beside the table straight after a match; laptops at desks, keyboard first.
- A wall tablet (Android, Fully Kiosk) to record by voice in Norwegian ("Aksel slo Marius 11-6"), and a TV showing a running tournament.
- Seasons with a cutover (`docs/season-cutover.md`). Tournaments with a group stage then a seeded knockout, best-of series and a third-place match.

## Capabilities and Constraints

- Leaderboard, History, Record Match, Players and player insights, Head-to-Head, Compare, Hall of Fame, Tournaments (groups and knockout), What's New, voice recording.
- Reads are public. Writes need sign-in: today one shared access code; accounts with roles per group (member, admin, site admin) and email or GitHub sign-in are built behind the `accounts` toggle and not yet live.
- Built on Next.js 16 (App Router), React, Tailwind, shadcn/ui and Upstash Redis on Vercel.
- **Terminology** (glossary in `docs/design-rubric.md` §4): PongHub, Leaderboard, match, head-to-head, ELO, Sign in. English UI; the TV display and voice page lean Norwegian.
- Mobile first, keyboard first: every main flow works with plain browser tabbing (`docs/design-principles.md`, Keyboard).
- Undecided: how leagues other than the office find and start PongHub (no public sign-up page or landing page exists yet).

## Brand Commitments

- Name: **PongHub**, with the existing logo (`components/PongHubLogo.tsx`).
- Voice: short, plain and factual, like a scoreboard. No exclamation marks, "please", "successfully", marketing words or cute asides (`docs/design-rubric.md` §5 and §7, enforced by the `ponghub/ui-copy` lint).
- Existing themes and design tokens are documented in `client/THEME.md`.

## Evidence on Hand

- Real match history: daily exports in `data_archive/`, and a sample league for local and preview data (`client/scripts/seed-data.mjs`).
- No testimonials, user counts or press. Don't invent any.

## Product Principles

1. Recording a match is the fastest thing in the app.
2. The numbers are trustworthy and explainable: derived from matches, never edited by hand.
3. Each page answers one question first (the Leaderboard: who's on top; History: what happened).
4. Works on a phone at the table, on a laptop with only the keyboard, and on a TV across the room.
5. Fairness is visible: rules are public and apply to everyone the same way.

## Accessibility & Inclusion

WCAG 2.1 AA: axe in the e2e flows and pa11y on page load, tap targets of at least 24px (44px flagged on touch), visible focus, and keyboard-only flows covered by tests (`tests/e2e/keyboard-*.spec.ts`).
