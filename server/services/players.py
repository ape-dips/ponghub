from __future__ import annotations

from typing import Any, Iterable, Optional

from server import config
from server.ratings import INITIAL_RATING
from server.storage import JsonStorage


class PlayerService:
    def __init__(self, storage: JsonStorage) -> None:
        self._storage = storage
        self._players_need_persist = False
        self.achievements = self._load_achievements()
        self.players = self._load_players()
        self.title_assignments: dict[int, dict[str, Any]] = {}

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

    def _load_achievements(self) -> dict[str, dict[str, Any]]:
        definitions: dict[str, dict[str, Any]] = {}
        for entry in self._storage.load_achievements():
            if not isinstance(entry, dict):
                continue
            raw_identifier = entry.get("id")
            if not isinstance(raw_identifier, str):
                continue
            identifier = raw_identifier.strip()
            if not identifier:
                continue

            definition = {"id": identifier}
            for key, value in entry.items():
                if key == "id":
                    continue
                definition[key] = value
            definitions[identifier] = definition
        return definitions

    def save_players(self) -> None:
        if not self._players_need_persist:
            return
        self._storage.save_players(self.players)
        self._players_need_persist = False

    # -----------------
    # Player helpers
    # -----------------

    @staticmethod
    def _default_stats() -> dict[str, int]:
        return {"matchesPlayed": 0, "wins": 0, "losses": 0}

    def _sanitize_achievement_ids(
        self, raw_value: Any, valid_ids: Optional[set[str]] | None = None
    ) -> list[str]:
        if not isinstance(raw_value, list):
            return []

        sanitized: list[str] = []
        seen: set[str] = set()
        for item in raw_value:
            if isinstance(item, str):
                identifier = item.strip()
            elif isinstance(item, (int, float)) and not isinstance(item, bool):
                identifier = str(int(item))
            else:
                continue

            if not identifier or identifier in seen:
                continue

            if valid_ids is not None and identifier not in valid_ids:
                continue

            sanitized.append(identifier)
            seen.add(identifier)

        return sanitized

    def _normalize_player_record(self, player: dict[str, Any]) -> dict[str, Any]:
        normalized = dict(player)

        for field in ("title", "achievements"):
            if field in normalized:
                normalized.pop(field)

        stats = normalized.get("stats")
        if isinstance(stats, dict):
            matches_played = int(stats.get("matchesPlayed", 0) or 0)
            wins = int(stats.get("wins", 0) or 0)
            losses = int(stats.get("losses", 0) or 0)
            normalized["stats"] = {
                "matchesPlayed": max(matches_played, 0),
                "wins": max(wins, 0),
                "losses": max(losses, 0),
            }
        else:
            normalized["stats"] = self._default_stats()

        valid_achievement_ids = set(self.achievements.keys())
        normalized["achievement_unlocked"] = self._sanitize_achievement_ids(
            normalized.get("achievement_unlocked"), valid_achievement_ids
        )

        return normalized

    def _serialize_player(self, player: dict[str, Any]) -> dict[str, Any]:
        stats = player.get("stats") or self._default_stats()

        wins = int(stats.get("wins", 0) or 0)
        losses = int(stats.get("losses", 0) or 0)
        matches_played = int(stats.get("matchesPlayed", wins + losses) or 0)
        if matches_played != wins + losses:
            matches_played = wins + losses

        win_rate = wins / matches_played if matches_played else 0.0

        achievement_ids = self._sanitize_achievement_ids(player.get("achievement_unlocked"))
        achievement_definitions = [
            dict(self.achievements[identifier])
            for identifier in achievement_ids
            if identifier in self.achievements
        ]

        return {
            "id": player["id"],
            "name": player["name"],
            "stats": {
                "matchesPlayed": matches_played,
                "wins": wins,
                "losses": losses,
                "winRate": round(win_rate, 4),
            },
            "achievement_unlocked": achievement_ids,
            "achievements": achievement_definitions,
            "title": self.title_assignments.get(player["id"]),
        }

    # -----------------
    # Public API
    # -----------------

    def list_players(self) -> list[dict[str, Any]]:
        return [self._serialize_player(player) for player in self.players]

    def list_achievements(self) -> list[dict[str, Any]]:
        return sorted(self.achievements.values(), key=lambda item: item.get("id", ""))

    def get_player(self, player_id: int) -> Optional[dict[str, Any]]:
        return next((player for player in self.players if player["id"] == player_id), None)

    def create_player(self, name: str) -> dict[str, Any]:
        trimmed = name.strip()
        if any(player["name"].casefold() == trimmed.casefold() for player in self.players):
            raise ValueError("duplicate")

        player = {
            "id": self._next_player_id(),
            "name": trimmed,
            "stats": self._default_stats(),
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

    def derive_stats_snapshot(self, player_id: int, matches: Iterable[dict[str, Any]]) -> dict[str, Any]:
        computed = self.build_player_stats(player_id, matches)
        wins = int(computed["wins"])
        losses = int(computed["losses"])
        matches_played = wins + losses

        return {
            "matchesPlayed": matches_played,
            "wins": wins,
            "losses": losses,
        }

    def ensure_profiles(self, matches: Iterable[dict[str, Any]], persist: bool = False) -> None:
        changed = False
        for player in self.players:
            stats = self.derive_stats_snapshot(player["id"], matches)
            if player.get("stats") != stats:
                player["stats"] = stats
                changed = True

        if persist and changed:
            self._players_need_persist = True
            self.save_players()

    def assign_titles(self, assignments: dict[int, dict[str, Any]]) -> None:
        self.title_assignments = assignments

    # -----------------
    # Serialization helpers for matches
    # -----------------

    def serialize_for_match_preview(
        self, player_id: int, matches: Iterable[dict[str, Any]]
    ) -> dict[str, Any]:
        player = self.get_player(player_id)
        if player is None:
            raise LookupError("not-found")

        payload = self._serialize_player(player)
        payload["stats"] = self.build_player_stats(player_id, matches)
        return payload
