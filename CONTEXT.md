# PongHub

A table tennis match tracking app where players record results, and the system computes ELO-based ratings per season.

## Language

**Season Archive**:
Git-committed JSON snapshots of each completed Season's Match History. Intended as the future data source for historical per-season Stats and aggregates on the Player Insights page — looking up a concluded Season's final Ratings without recalculating from scratch.
_Avoid_: Data archive, backup (it has domain significance beyond just recovery)

**Match History**:
The global reverse-chronological log of all recorded Matches, filterable by player and time window.
_Avoid_: Match log, activity feed, feed

**Head-to-Head**:
The win/loss record between two Players. Appears in two contexts: as a two-player summary before recording a Match, and as a full opponent breakdown within Player Insights.
_Avoid_: Matchup (overloaded in the code — avoid as a domain term)

### Matches

**Match**:
A single table tennis game between two players, resulting in a winner.
_Avoid_: Game, result, bout

**recorded_at**:
The timestamp of when a Match was entered into the system. Matches are often recorded after they were physically played, in the order they occurred. ELO ratings are calculated in this order.
_Avoid_: played_at

**Leaderboard**:
The home page — all players ranked by Rating for the active Season.
_Avoid_: Standings (the /standings route is a legacy redirect)

**Roster**:
The administrative list of registered players. Used to add or rename players.
_Avoid_: Player list, player directory

### Players & Ratings

**Placement**:
A feature-toggled state where a new Player is hidden from the Leaderboard until they have played enough Matches (by count or by number of distinct opponents). Ratings still accrue normally — Placement only affects Leaderboard visibility.
_Avoid_: Provisional, calibration, soft-cap

**Stats**:
A player's per-season summary numbers: wins, losses, and Rating. Shown on the leaderboard/standings.
_Avoid_: AggregateStats, PlayerAggregateStats, summary

**Insights**:
Rich analytics for a single player: ELO timeline, win streaks, head-to-head dominators/victims, activity by day and hour.
_Avoid_: Analytics, profile, details

**Rating**:
A player's ELO score within a Season, recalculated on demand from the full ordered Match history. This is the number players actually reference ("I'm 1284, only 13 behind you").
_Avoid_: MMR, score, rank

**K-factor**:
Controls how many Rating points are at stake per Match. Higher K = faster, more volatile Ratings; lower K = slower and more stable. PongHub uses K=64 by default (high, to keep Ratings responsive in a small group), further scaled 1.0×–1.5× by the score margin of the Match. Stored in code as `baseCoefficient`.
_Avoid_: baseCoefficient, coefficient

**Tier**:
A named band (Bronze, Silver, Gold…) derived from a Rating purely for visual flair. Not something players reason about competitively.
_Avoid_: RatingTier, rank, division

**Season**:
A bounded time period (~4 months) with its own Rating configuration. Ratings reset implicitly at the start of a new Season because Match History is cleared. Each Season records a champion via `seasonWinnerId`. Season rotation is a manual multi-step process: archive → create new Season in Redis → swap `isActive` → set champion → clear Match History.
_Avoid_: Period

**League**:
A set of Players who record Matches together, with its own Seasons, Ratings and Tournaments, kept apart from every other League. Players join with the League's invite code; its admins manage it. The original league (id `legacy`) keeps PongHub's old URLs. Behind the `accounts` toggle. Code and storage below the routes still call it a group (`GroupRef`, `g:<id>:` keys).
_Avoid_: Group (only a Tournament has groups), team, club

**Season Rotation**:
The manual process of ending the active Season and starting a new one. Steps must happen in order: archive → create Season → swap `isActive` → set champion → clear Match History. Match History can be recovered from the git-committed archive, but any matches recorded since the last backup would be lost. Running backup out of order causes the archive to capture the wrong season's matches. Automation is a known gap.
_Avoid_: Season reset, season change, rollover

### Tournaments

**Tournament**:
A single-elimination bracket among a subset of Players. Tournament Matches are recorded as regular Matches and count toward Season Ratings — this is the current intentional behaviour, pending user feedback on whether it should stay that way. A MatchRecord carries no origin field; if isolation is ever needed, an origin field would need to be added.
_Avoid_: Competition, cup
