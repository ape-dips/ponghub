# How PongHub works: ratings and tournaments

PongHub's rules are all in this repository's code, and nobody gets a special
case. This page describes them in plain language, with a link to the code for
each one, so anyone can check them. A season's settings (starting rating, K)
can change from one season to the next. The rules below don't.

## ELO ratings

Code: [`client/lib/elo.ts`](../client/lib/elo.ts), defaults in
[`client/lib/config.ts`](../client/lib/config.ts).

**Ratings are calculated from the matches, never stored or set by hand.**
After every recorded, edited or deleted match, PongHub replays every match of
the season in the order they were played and calculates every rating from
scratch. No endpoint, setting or admin page changes a rating directly. The
only way to change someone's rating is a match.

For each match, oldest first:

1. Everyone starts the season on the same rating (the season's starting
   rating, 400 by default).
2. **Expected result.** Before the match, each player's chance of winning is
   worked out from the rating gap:
   `expected = 1 / (1 + 10^((opponent's rating - your rating) / 400))`.
   Two equal players are each expected to win 50% of the time. A player 200
   points higher is expected to win about 76% of the time.
3. **How much the match is worth (K).** The season's base K (64 by default) is
   multiplied by between 1.0 and 1.5 depending on the score margin:
   - a margin of 2 or less (11-9, 12-10) gives 1.0×
   - a margin of 11 or more (11-0) gives 1.5×
   - anything in between scales linearly (11-5, a margin of 6, gives about 1.22×).
4. **New ratings.** `new rating = old rating + K × (result - expected)`,
   where the result is 1 for the winner and 0 for the loser. The winner gains
   exactly what the loser loses.

What follows from this:
- Beating someone rated higher earns more than beating someone rated lower,
  and losing to a lower-rated player costs more.
- A dominant win moves ratings up to 50% more than a close one.
- Who records a match, or which side they're on in the form, makes no
  difference. Only who won and the score count.
- The Leaderboard shows ratings rounded to whole numbers, but the calculation
  keeps the full value.

**Ranks on the Leaderboard.** Code:
[`client/lib/leaderboardRanks.ts`](../client/lib/leaderboardRanks.ts).
- Every player with at least one match this season is ranked, highest
  rating first.
- Players who show the same rating share a rank, and the next rank is
  skipped: 1, 2, 2, 4. Within a tie, names go in alphabetical order.
- Hiding players (inactive, or still in placement) doesn't renumber anyone:
  the others keep their rank, so the list can read 1, 4, 7.
- "Last 7 days" and the 7-day change both cover exactly the last 7 days,
  and rank moves there count the same players the same way.
- With accounts (coming, #257), a player whose account leaves the league is
  left off the Leaderboard, and the others are ranked without them. Their
  matches stay in history and still count in everyone's ratings, so no one's
  rating changes. Code:
  [`client/lib/leaderboardRows.ts`](../client/lib/leaderboardRows.ts).

**Tournament matches are ordinary rated matches.** Every game played in a
tournament is recorded like any other match and counts for ELO the same way.
In a best of 3, 5 or 7, each game counts as its own match.

**Seasons.** A new season starts everyone again on the starting rating. The
previous season's final ratings are kept as history.

## Tournament seeding

Seeds always come from **current season ratings at the moment the tournament
is created**, highest first. If two players have exactly the same rating, the
one listed first in the request goes first. Code:
[`client/lib/server/services/tournaments.ts`](../client/lib/server/services/tournaments.ts)
(`createTournament`).

### Knockout tournaments

Code: [`client/lib/tournamentKnockout.ts`](../client/lib/tournamentKnockout.ts).

- A standard bracket: seed 1 plays the lowest seed, seed 2 the second
  lowest, and so on. Seeds 1 and 2 are in opposite halves, so they can only
  meet in the final.
- When the player count isn't a power of two (8, 16, ...), the best seeds get
  the byes and go straight to round 2.
- The two semifinal losers play for third place. A tournament with only one
  semifinal match (2 or 3 players) has no third-place match.
- The final decides the champion. The tournament is finished once the final
  and the third-place match have both been played, in either order.
- Correcting a semifinal so the other player wins also changes who plays for
  third. A third-place result that was already in is removed, along with the
  final's.
- Tournaments that were still running when third-place matches arrived got
  one, with the semifinal losers already known put in. Finished tournaments
  were left as they were.

### Groups + knockout tournaments: the draw

Code: `drawGroups` in [`client/lib/tournamentGroups.ts`](../client/lib/tournamentGroups.ts),
called from [`client/lib/server/services/tournamentsCreate.ts`](../client/lib/server/services/tournamentsCreate.ts).

With G groups:

1. **Top seeds, one per group.** The G highest-rated players head one group
   each: seed 1 in group A, seed 2 in group B, and so on. The best players
   can't knock each other out in the group stage.
2. **Everyone else is drawn at random.** The remaining players are shuffled
   (a Fisher–Yates shuffle, so every order is equally likely) and dealt into
   the remaining places. Your rating has no effect on which group you land
   in.
3. **Group sizes differ by at most one.** When the players don't divide
   evenly, the extra places go to the last groups, the ones headed by the
   lower top seeds. 14 players in 4 groups are 3, 3, 4 and 4.

The draw happens once, on the server, when the tournament is created, using
the operating system's cryptographic random number generator
(`crypto.randomInt`). It can't be predicted, and there is no redraw: the
dialog shows only the top seeds before you press Create. The result is saved
with the tournament and never changes.

### Group matches and tables

Code: `roundRobinMatches` and `groupStandings` in
[`client/lib/tournamentGroups.ts`](../client/lib/tournamentGroups.ts).

- Everyone in a group plays everyone else once, scheduled in rounds so nobody
  plays twice in a round. With "Any order", group matches can be played in
  any order.
- The table is ordered by **wins**. Players level on wins are separated by:
  1. the match between them, but only when exactly two players are level
     (with three or more, head-to-head can go round in a circle, so it's
     skipped)
  2. game difference (games won minus games lost)
  3. point difference
  4. their seed (rating at creation), only if nothing above separates them
- When a step splits the level players into smaller groups, each group that
  is still level starts again from step 1. So when one player is separated
  from three, the two left are decided by the match between them, not by
  seed.
- Game and point difference count every group match a player played, not
  just the matches between the level players. Point difference plays the
  role of goal difference in football.
- The group table shows both: G± is game difference and P± is point
  difference (S± and P± on the Norwegian TV display).

#### A three-way tie, worked through

Group C of a test tournament: Marius, Morten M, Aksel and Kristoffer, seeded
in that order. Every match was one game.

| Match | Result |
|-------|--------|
| Marius – Kristoffer | 11–5 |
| Aksel – Morten M | 11–9 |
| Aksel – Marius | 11–5 |
| Kristoffer – Morten M | 11–6 |
| Marius – Morten M | 11–9 |
| Kristoffer – Aksel | 11–8 |

| Player | Wins | Games | Points | Point difference |
|--------|------|-------|--------|------------------|
| Aksel | 2 | 2–1 | 30–25 | +5 |
| Marius | 2 | 2–1 | 27–25 | +2 |
| Kristoffer | 2 | 2–1 | 27–25 | +2 |
| Morten M | 0 | 0–3 | 24–33 | −9 |

1. Wins: Marius, Aksel and Kristoffer have two each, so Morten M is fourth.
2. Head-to-head is skipped, because three players are level. It would not
   have helped anyway: Marius beat Kristoffer, Kristoffer beat Aksel and
   Aksel beat Marius.
3. Game difference: +1 each, so nobody is separated.
4. Point difference: Aksel +5, Marius +2, Kristoffer +2. Aksel is first.
5. Marius and Kristoffer are still level, and now only two players are level,
   so they start again from step 1: the match between them. Marius beat
   Kristoffer 11–5, so Marius is second, and Aksel and Marius go through. Seed
   never comes into it.

The test `client/tests/unit/tournamentTieBreak.test.ts` replays this group
and checks every number above.

### From the groups to the knockout

Code: `groupQualifiers` in [`client/lib/tournamentGroups.ts`](../client/lib/tournamentGroups.ts)
and `groupKnockoutOrder` in [`client/lib/tournamentKnockout.ts`](../client/lib/tournamentKnockout.ts).

- The top 1 or 2 of each group go through, as chosen when the tournament was
  created.
- Knockout seeds: the group winners in group order (A1, B1, C1, ...), then the
  runners-up in group order (A2, B2, ...). Then the standard bracket above.
- A group's winner and runner-up start in opposite halves of the bracket,
  so they can only meet in the final, just like seeds 1 and 2. The group
  winners keep their places in the standard bracket (and the byes). The
  runner-up places in each half go to the runners-up whose group winner is
  in the other half, the best seed first.
- As soon as a group has played all its matches, its qualifiers take their
  places in the knockout. The places of groups still playing show which
  group place fills them ("B2"). Knockout matches can be played once every
  group is done.
- Until the first knockout result is in, the knockout is always the one the
  group tables give. If a group result is corrected before then, or these
  rules change, it is filled again. Once a knockout result
  is in, group results can't be changed.

### Series length

Code: `requiredFormat` in [`client/lib/tournamentSeries.ts`](../client/lib/tournamentSeries.ts).

- A tournament either lets each match's length (best of 1, 3, 5 or 7) be
  picked when its result is recorded, or sets one length per stage: group
  matches, knockout matches and the final. The third-place match is played
  at the knockout matches' length.
- With set lengths, a result recorded at any other length is refused. The
  record form shows the length and offers no choice.
- The lengths can be changed while the tournament runs. They apply to the
  matches still to play. Results already in keep the length they were
  played at.
- A series ends as soon as a player has won the games they need (2 of 3,
  3 of 5, 4 of 7). Games after that don't count.

## Who can change what

- Anyone can view everything without signing in.
- Recording, editing and deleting matches, and creating or running
  tournaments, needs the shared office sign-in code. Everyone who has the
  code has the same rights. There are no admin-only actions in the app.
- Guessing the code is limited: after 10 wrong codes from one network
  address, that address can't sign in for 15 minutes, counted from its first
  wrong code. A correct sign-in clears the count. Code:
  [`client/lib/server/services/loginAttempts.ts`](../client/lib/server/services/loginAttempts.ts).
- With accounts (coming, #257), each account plays as one player per
  league. Joining a league gives you a player with your name; creating a
  league doesn't. A league admin can link you to your player from before
  accounts instead, or create one for you. A wrong link can be undone: the
  player gets back the name it had before and keeps its matches. Renaming
  your account renames your player. None of this changes a rating: ratings
  follow the player, not the name.
- PongHub doesn't record who made a change. The daily backup
  ([`.github/workflows/kv-backup.yml`](../.github/workflows/kv-backup.yml))
  commits the season's players, matches and seasons to `data_archive/` every
  day. If a past result is edited, the git history of those files shows it.

## Checking the rules yourself

The tests pin down every rule above:
[`client/tests/unit/tournamentGroups.test.ts`](../client/tests/unit/tournamentGroups.test.ts),
[`client/tests/integration/tournamentGroups.test.ts`](../client/tests/integration/tournamentGroups.test.ts),
[`client/tests/integration/tournamentFormats.test.ts`](../client/tests/integration/tournamentFormats.test.ts),
and [`client/tests/unit/ratingOracle.test.ts`](../client/tests/unit/ratingOracle.test.ts).
The last one replays every finished season from `data_archive/` and fails if
the ratings it calculates differ from the ones that were stored.
