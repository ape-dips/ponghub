from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from server.storage import JsonStorage
from server.utils import parse_iso


class MatchService:
    def __init__(self, storage: JsonStorage, player_service: Any) -> None:
        self._storage = storage
        self._player_service = player_service
        self.matches: list[dict[str, Any]] = self._storage.load_matches()

    # -----------------
    # Persistence helpers
    # -----------------

    def _persist_matches(self) -> None:
        try:
            self._storage.save_matches(self.matches)
        except RuntimeError as error:
            raise RuntimeError(f"Failed to persist matches.json: {error}") from error

    def _next_match_id(self) -> int:
        if not self.matches:
            return 1
        return max(match.get("id", 0) for match in self.matches) + 1

    # -----------------
    # Validation helpers
    # -----------------

    def _validate_match_payload(self, payload: dict[str, Any]) -> tuple[int, int, int, list[int]]:
        player_one_id = payload.get("playerOneId")
        player_two_id = payload.get("playerTwoId")
        scores = payload.get("scores")

        if not all(isinstance(value, int) for value in [player_one_id, player_two_id]):
            raise ValueError("playerOneId and playerTwoId must be provided as integers")

        if player_one_id == player_two_id:
            raise ValueError("playerOneId and playerTwoId must be different")

        winner_lookup = payload.get("winnerId")
        if not isinstance(winner_lookup, int):
            raise ValueError("winnerId must be provided as an integer")

        if winner_lookup not in {player_one_id, player_two_id}:
            raise ValueError("winnerId must belong to one of the players")

        if (
            not isinstance(scores, list)
            or len(scores) != 2
            or not all(isinstance(value, int) for value in scores)
        ):
            raise ValueError("scores must be provided as a list of exactly two integers")

        if any(value < 0 for value in scores):
            raise ValueError("scores cannot be negative")

        if scores[0] == scores[1]:
            raise ValueError("Matches cannot end in a tie")

        if (
            self._player_service.get_player(player_one_id) is None
            or self._player_service.get_player(player_two_id) is None
        ):
            raise LookupError("One or both players were not found")

        winner_index = 0 if winner_lookup == player_one_id else 1

        if scores[winner_index] <= scores[1 - winner_index]:
            raise ValueError("Winner must have the higher score")

        if max(scores) < 11:
            raise ValueError("Matches go to at least 11 points in table tennis")

        if abs(scores[0] - scores[1]) < 2:
            raise ValueError("Matches must be won by at least two points")

        return player_one_id, player_two_id, winner_lookup, [int(scores[0]), int(scores[1])]

    def _coerce_played_at(self, payload: dict[str, Any], existing: Optional[str]) -> str:
        if "playedAt" not in payload and "played_at" not in payload:
            return existing or datetime.now(timezone.utc).isoformat()
        played_at_value = payload.get("playedAt", payload.get("played_at"))
        if not isinstance(played_at_value, str):
            raise ValueError("playedAt must be an ISO 8601 string when provided")
        try:
            parse_iso(played_at_value)
        except ValueError as error:
            raise ValueError(f"Invalid playedAt timestamp: {error}") from error
        return played_at_value

    # -----------------
    # Public API
    # -----------------

    def list_matches(self) -> list[dict[str, Any]]:
        return sorted(self.matches, key=lambda match: parse_iso(match["played_at"]), reverse=True)

    def record_match(self, payload: dict[str, Any]) -> dict[str, Any]:
        player_one_id, player_two_id, winner_lookup, scores = self._validate_match_payload(payload)

        match = {
            "id": self._next_match_id(),
            "played_at": datetime.now(timezone.utc).isoformat(),
            "players": [player_one_id, player_two_id],
            "winner": winner_lookup,
            "scores": scores,
        }

        self.matches.append(match)

        try:
            self._persist_matches()
        except RuntimeError as error:
            self.matches.pop()
            raise

        try:
            self._player_service.ensure_profiles(self.matches, persist=True)
        except RuntimeError as error:
            self.matches.pop()
            try:
                self._persist_matches()
            except RuntimeError:
                pass
            self._player_service.ensure_profiles(self.matches, persist=False)
            raise

        return match

    def update_match(self, match_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        match = next((item for item in self.matches if item.get("id") == match_id), None)
        if match is None:
            raise LookupError("Match was not found")

        player_one_id, player_two_id, winner_lookup, scores = self._validate_match_payload(payload)

        previous_state = {
            "players": list(match["players"]),
            "scores": list(match["scores"]),
            "winner": match["winner"],
            "played_at": match.get("played_at"),
        }

        match["players"] = [player_one_id, player_two_id]
        match["scores"] = scores
        match["winner"] = winner_lookup
        match["played_at"] = self._coerce_played_at(payload, previous_state["played_at"])

        try:
            self._persist_matches()
        except RuntimeError as error:
            match["players"] = previous_state["players"]
            match["scores"] = previous_state["scores"]
            match["winner"] = previous_state["winner"]
            match["played_at"] = previous_state["played_at"]
            self._player_service.ensure_profiles(self.matches, persist=False)
            raise

        try:
            self._player_service.ensure_profiles(self.matches, persist=True)
        except RuntimeError as error:
            match["players"] = previous_state["players"]
            match["scores"] = previous_state["scores"]
            match["winner"] = previous_state["winner"]
            match["played_at"] = previous_state["played_at"]
            try:
                self._persist_matches()
            except RuntimeError:
                pass
            self._player_service.ensure_profiles(self.matches, persist=False)
            raise

        return match

    def delete_match(self, match_id: int) -> None:
        match_index = next((index for index, match in enumerate(self.matches) if match.get("id") == match_id), None)
        if match_index is None:
            raise LookupError("Match was not found")

        removed_match = self.matches.pop(match_index)

        try:
            self._persist_matches()
        except RuntimeError as error:
            self.matches.insert(match_index, removed_match)
            raise

        try:
            self._player_service.ensure_profiles(self.matches, persist=True)
        except RuntimeError as error:
            self.matches.insert(match_index, removed_match)
            try:
                self._persist_matches()
            except RuntimeError:
                pass
            self._player_service.ensure_profiles(self.matches, persist=False)
            raise

    def get_matches(self) -> list[dict[str, Any]]:
        return self.matches

    def get_match(self, match_id: int) -> Optional[dict[str, Any]]:
        return next((match for match in self.matches if match.get("id") == match_id), None)