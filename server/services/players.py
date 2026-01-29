from __future__ import annotations

from typing import Any, Iterable, Optional

from server.ratings import INITIAL_RATING
from server.services.seasons import SeasonsService
from server.storage import JsonStorage
from server.services.achievements import AchievementsService


class PlayerService:
    def __init__(
        self,
        storage: JsonStorage,
        achievements_service: AchievementsService,
        seasons_service: SeasonsService,
    ) -> None:
        self._storage = storage
        self._achievements_service = achievements_service
        self._seasons_service = seasons_service
        self._players_need_persist = False
        self.players = self._load_players()

    # -----------------
    # Loaders / Savers
    # -----------------

    def _load_players(self) -> list[dict[str, Any]]:
        players = []
        for record in self._storage.load_players():
            normalized = self._normalize_player_record(record)
            if normalized != record:
                self._players_need_persist = True
            players.append(normalized)
        return players

    def save_players(self) -> None:
        if not self._players_need_persist:
            return
        self._storage.save_players(self.players)
        self._players_need_persist = False

    # -----------------
    # Player helpers
    # -----------------

    @staticmethod
    def _default_stats() -> dict[str, Any]:
        return {
            "matchesPlayed": 0,
            "wins": 0,
            "losses": 0,
            "finalElo": None,
            "bestElo": None,
            "worstElo": None,
            "matchups": {},
        }

    @staticmethod
    def _normalize_elo_snapshot(value: Any) -> int | None:
        if value is None:
            return None
        try:
            return int(value)
        except (TypeError, ValueError):
            return None

    @staticmethod
    def _normalize_matchups(raw: Any) -> dict[str, dict[str, Any]]:
        matchups: dict[str, dict[str, Any]] = {}
        if not isinstance(raw, dict):
            return matchups

        for key, value in raw.items():
            try:
                opponent_id = str(int(key))
            except (TypeError, ValueError):
                continue

            if not isinstance(value, dict):
                continue

            wins = int(value.get("wins", 0) or 0)
            losses = int(value.get("losses", 0) or 0)
            last_played = value.get("lastPlayedAt") if isinstance(value.get("lastPlayedAt"), str) else None
            last_match_id_raw = value.get("lastMatchId")
            last_match_id: int | None
            if isinstance(last_match_id_raw, int):
                last_match_id = last_match_id_raw
            elif isinstance(last_match_id_raw, str) and last_match_id_raw.isdigit():
                last_match_id = int(last_match_id_raw)
            else:
                last_match_id = None

            matchups[opponent_id] = {
                "wins": max(wins, 0),
                "losses": max(losses, 0),
                "lastPlayedAt": last_played,
                "lastMatchId": last_match_id,
            }

        return matchups

    def _normalize_player_record(self, player: dict[str, Any]) -> dict[str, Any]:
        normalized = dict(player)

        for field in ("title", "achievements"):
            if field in normalized:
                normalized.pop(field)

        current_season_id = str(self._seasons_service.get_active_season().get("id", 1))
        seasons = normalized.get("seasons") if isinstance(normalized.get("seasons"), dict) else {}
        normalized_seasons: dict[str, dict[str, Any]] = {}
        for key, value in seasons.items():
            if not isinstance(value, dict):
                continue
            normalized_seasons[str(key)] = dict(value)

        raw_stats = normalized.get("season_1") or normalized.get("stats")
        matchups = self._normalize_matchups(raw_stats.get("matchups")) if isinstance(raw_stats, dict) else {}
        final_elo = self._normalize_elo_snapshot(raw_stats.get("finalElo")) if isinstance(raw_stats, dict) else None
        best_elo = self._normalize_elo_snapshot(raw_stats.get("bestElo")) if isinstance(raw_stats, dict) else None
        worst_elo = self._normalize_elo_snapshot(raw_stats.get("worstElo")) if isinstance(raw_stats, dict) else None

        if isinstance(raw_stats, dict):
            matches_played = int(raw_stats.get("matchesPlayed", 0) or 0)
            wins = int(raw_stats.get("wins", 0) or 0)
            losses = int(raw_stats.get("losses", 0) or 0)
            normalized_seasons.setdefault(current_season_id, {})
            normalized_seasons[current_season_id] = {
                "matchesPlayed": max(matches_played, 0),
                "wins": max(wins, 0),
                "losses": max(losses, 0),
                "finalElo": final_elo,
                "bestElo": best_elo,
                "worstElo": worst_elo,
                "matchups": matchups,
            }
        else:
            normalized_seasons.setdefault(current_season_id, self._default_stats())

        if "stats" in normalized:
            normalized.pop("stats", None)
        if "season_1" in normalized:
            normalized.pop("season_1", None)

        normalized["seasons"] = normalized_seasons

        normalized["achievement_unlocked"] = self._achievements_service.sanitize_ids(
            normalized.get("achievement_unlocked")
        )

        return normalized

    def _serialize_player(self, player: dict[str, Any]) -> dict[str, Any]:
        seasons = player.get("seasons") if isinstance(player.get("seasons"), dict) else {}
        serialized_seasons: dict[str, dict[str, Any]] = {}
        for season_id, stats in seasons.items():
            if not isinstance(stats, dict):
                continue

            wins = int(stats.get("wins", 0) or 0)
            losses = int(stats.get("losses", 0) or 0)
            matches_played = int(stats.get("matchesPlayed", wins + losses) or 0)
            matchups_raw = stats.get("matchups") if isinstance(stats, dict) else {}
            final_elo = self._normalize_elo_snapshot(stats.get("finalElo") if isinstance(stats, dict) else None)
            best_elo = self._normalize_elo_snapshot(stats.get("bestElo") if isinstance(stats, dict) else None)
            worst_elo = self._normalize_elo_snapshot(stats.get("worstElo") if isinstance(stats, dict) else None)
            if matches_played != wins + losses:
                matches_played = wins + losses

            win_rate = wins / matches_played if matches_played else 0.0

            serialized_seasons[str(season_id)] = {
                "matchesPlayed": matches_played,
                "wins": wins,
                "losses": losses,
                "winRate": round(win_rate, 4),
                "finalElo": final_elo,
                "bestElo": best_elo,
                "worstElo": worst_elo,
                "matchups": self._serialize_matchups(matchups_raw),
            }

        achievement_ids = self._achievements_service.sanitize_ids(player.get("achievement_unlocked"))
        definitions = self._achievements_service.definitions
        achievement_definitions = [
            dict(definitions[identifier])
            for identifier in achievement_ids
            if identifier in definitions
        ]

        return {
            "id": player["id"],
            "name": player["name"],
            "seasons": serialized_seasons,
            "achievement_unlocked": achievement_ids,
            "achievements": achievement_definitions,
        }

    def _serialize_matchups(self, matchups_raw: Any) -> list[dict[str, Any]]:
        if not isinstance(matchups_raw, dict):
            return []

        payload: list[dict[str, Any]] = []
        for opponent_id_raw, record in matchups_raw.items():
            try:
                opponent_id = int(opponent_id_raw)
            except (TypeError, ValueError):
                continue

            wins = int(record.get("wins", 0) or 0) if isinstance(record, dict) else 0
            losses = int(record.get("losses", 0) or 0) if isinstance(record, dict) else 0
            total = wins + losses
            last_played_at = record.get("lastPlayedAt") if isinstance(record, dict) else None
            last_match_id = record.get("lastMatchId") if isinstance(record, dict) else None

            opponent = self.get_player(opponent_id)

            payload.append(
                {
                    "opponentId": opponent_id,
                    "opponentName": opponent.get("name") if opponent else "Unknown",
                    "wins": max(wins, 0),
                    "losses": max(losses, 0),
                    "total": max(total, 0),
                    "winRate": (wins / total) if total else 0.0,
                    "lastPlayedAt": last_played_at if isinstance(last_played_at, str) else None,
                    "lastMatchId": last_match_id if isinstance(last_match_id, int) else None,
                }
            )

        return sorted(payload, key=lambda entry: entry["opponentName"].casefold())

    # -----------------
    # Public API
    # -----------------

    def list_players(self) -> list[dict[str, Any]]:
        return [self._serialize_player(player) for player in self.players]

    def list_achievements(self) -> list[dict[str, Any]]:
        return self._achievements_service.list_achievements()

    def get_player(self, player_id: int) -> Optional[dict[str, Any]]:
        return next((player for player in self.players if player["id"] == player_id), None)

    def get_player_matchups(self, player_id: int, matches: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
        if self.get_player(player_id) is None:
            raise LookupError("not-found")

        snapshot = self.derive_stats_snapshot(player_id, matches)
        return self._serialize_matchups(snapshot.get("matchups"))

    def create_player(self, name: str) -> dict[str, Any]:
        trimmed = name.strip()
        if any(player["name"].casefold() == trimmed.casefold() for player in self.players):
            raise ValueError("duplicate")

        current_season_id = str(self._seasons_service.get_active_season().get("id", 1))

        player = {
            "id": self._next_player_id(),
            "name": trimmed,
            "seasons": {current_season_id: self._default_stats()},
            "achievement_unlocked": [],
        }
        self.players.append(player)
        self._players_need_persist = True
        self.save_players()
        return self._serialize_player(player)

    def update_player(self, player_id: int, name: str) -> dict[str, Any]:
        player = self.get_player(player_id)
        if player is None:
            raise LookupError("not-found")

        trimmed_name = name.strip()
        if any(
            other_player["id"] != player_id
            and other_player["name"].casefold() == trimmed_name.casefold()
            for other_player in self.players
        ):
            raise ValueError("duplicate")

        player["name"] = trimmed_name
        self._players_need_persist = True
        self.save_players()
        return self._serialize_player(player)

    def delete_player(self, player_id: int) -> None:
        index = next((idx for idx, player in enumerate(self.players) if player["id"] == player_id), None)
        if index is None:
            raise LookupError("not-found")

        self.players.pop(index)
        self._players_need_persist = True
        self.save_players()

    def next_player_id(self) -> int:
        return self._next_player_id()

    # -----------------
    # Internal helpers
    # -----------------

    def _next_player_id(self) -> int:
        if not self.players:
            return 1
        return max(player["id"] for player in self.players) + 1

    def current_season_id(self) -> int | str:
        season_id = str(self._seasons_service.get_active_season().get("id", 1))
        return int(season_id) if season_id.isdigit() else season_id

    # -----------------
    # Stats / Snapshots
    # -----------------

    @staticmethod
    def _scores_by_player(match: dict[str, Any]) -> dict[int, int]:
        player_ids = match.get("players", [])
        scores = match.get("scores", [])
        mapping: dict[int, int] = {}
        for index, player_id in enumerate(player_ids):
            try:
                mapping[int(player_id)] = int(scores[index])
            except (IndexError, ValueError, TypeError):
                mapping[int(player_id)] = 0
        return mapping

    def build_player_stats(self, player_id: int, matches: Iterable[dict[str, Any]]) -> dict[str, Any]:
        player_matches = [match for match in matches if player_id in match.get("players", [])]
        wins = sum(1 for match in player_matches if match.get("winner") == player_id)
        losses = len(player_matches) - wins

        last_game = None
        if player_matches:
            most_recent = max(player_matches, key=lambda match: match.get("played_at", ""))
            opponent_id = next(pid for pid in most_recent.get("players", []) if pid != player_id)
            opponent_record = self.get_player(opponent_id)
            scores = self._scores_by_player(most_recent)
            last_game = {
                "matchId": most_recent.get("id"),
                "playedAt": most_recent.get("played_at"),
                "opponent": self._serialize_player(opponent_record) if opponent_record else None,
                "didWin": most_recent.get("winner") == player_id,
                "playerScore": scores.get(player_id),
                "opponentScore": scores.get(opponent_id),
            }

        return {"wins": wins, "losses": losses, "lastGame": last_game}

    def build_head_to_head(
        self, player_one_id: int, player_two_id: int, matches: Iterable[dict[str, Any]]
    ) -> dict[str, Any]:
        meetings = [
            match
            for match in matches
            if set(match.get("players", [])) == {player_one_id, player_two_id}
        ]

        player_one_wins = sum(1 for match in meetings if match["winner"] == player_one_id)
        player_two_wins = sum(1 for match in meetings if match["winner"] == player_two_id)

        last_game = None
        if meetings:
            most_recent = max(meetings, key=lambda match: match.get("played_at", ""))
            scores = self._scores_by_player(most_recent)
            winner_id = most_recent.get("winner")
            winner_record = self.get_player(winner_id) if isinstance(winner_id, int) else None
            last_game = {
                "matchId": most_recent.get("id"),
                "playedAt": most_recent.get("played_at"),
                "winnerId": winner_id,
                "winnerName": winner_record["name"] if winner_record else "Unknown",
                "scores": [
                    scores.get(player_one_id, 0),
                    scores.get(player_two_id, 0),
                ],
            }

        return {
            "totalMatches": len(meetings),
            "playerOneWins": player_one_wins,
            "playerTwoWins": player_two_wins,
            "lastGame": last_game,
        }

    def build_player_matchups(self, player_id: int, matches: Iterable[dict[str, Any]]) -> dict[str, dict[str, Any]]:
        matchups: dict[str, dict[str, Any]] = {}
        for match in matches:
            players = match.get("players", [])
            if not isinstance(players, list) or player_id not in players or len(players) != 2:
                continue

            try:
                opponent_id = next(pid for pid in players if pid != player_id)
            except StopIteration:
                continue

            opponent_key = str(int(opponent_id))
            record = matchups.get(opponent_key, {"wins": 0, "losses": 0, "lastPlayedAt": None, "lastMatchId": None})

            did_win = match.get("winner") == player_id
            record["wins"] = int(record.get("wins", 0)) + (1 if did_win else 0)
            record["losses"] = int(record.get("losses", 0)) + (0 if did_win else 1)

            played_at = match.get("played_at") if isinstance(match.get("played_at"), str) else None
            match_id = match.get("id") if isinstance(match.get("id"), int) else None

            current_last_played = record.get("lastPlayedAt") if isinstance(record.get("lastPlayedAt"), str) else None
            if played_at and (current_last_played is None or played_at > current_last_played):
                record["lastPlayedAt"] = played_at
                record["lastMatchId"] = match_id

            matchups[opponent_key] = record

        return matchups

    def derive_stats_snapshot(self, player_id: int, matches: Iterable[dict[str, Any]]) -> dict[str, Any]:
        computed = self.build_player_stats(player_id, matches)
        wins = int(computed["wins"])
        losses = int(computed["losses"])
        matches_played = wins + losses
        matchups = self.build_player_matchups(player_id, matches)

        return {
            "matchesPlayed": matches_played,
            "wins": wins,
            "losses": losses,
            "matchups": matchups,
        }

    def ensure_profiles(self, matches: Iterable[dict[str, Any]], persist: bool = False) -> None:
        changed = False
        current_season_id = str(self._seasons_service.get_active_season().get("id", 1))
        for player in self.players:
            stats = self.derive_stats_snapshot(player["id"], matches)
            seasons = player.get("seasons") if isinstance(player.get("seasons"), dict) else {}
            existing_season = seasons.get(current_season_id) if isinstance(seasons.get(current_season_id), dict) else {}
            merged = dict(existing_season)
            merged.update(stats)
            if existing_season != merged:
                seasons = dict(seasons)
                seasons[current_season_id] = merged
                player["seasons"] = seasons
                changed = True

        if persist and (changed or self._players_need_persist):
            self._players_need_persist = True
            self.save_players()

    # -----------------
    # Serialization helpers for matches
    # -----------------

    def serialize_for_match_preview(
        self, player_id: int, matches: Iterable[dict[str, Any]]
    ) -> dict[str, Any]:
        player = self.get_player(player_id)
        if player is None:
            raise LookupError("not-found")

        current_season_id = str(self._seasons_service.get_active_season().get("id", 1))
        payload = self._serialize_player(player)
        payload["currentSeason"] = self.build_player_stats(player_id, matches)
        payload["currentSeasonId"] = int(current_season_id) if current_season_id.isdigit() else current_season_id
        return payload
