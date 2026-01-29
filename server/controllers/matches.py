from __future__ import annotations

from typing import Any

from server.services.matches import MatchService
from server.services.players import PlayerService


class MatchController:
    """Coordinates match operations with supporting services."""

    def __init__(self, match_service: MatchService, player_service: PlayerService) -> None:
        self._match_service = match_service
        self._player_service = player_service

    def record_match(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._match_service.record_match(payload)

    def update_match(self, match_id: int, payload: dict[str, Any]) -> dict[str, Any]:
        return self._match_service.update_match(match_id, payload)

    def delete_match(self, match_id: int) -> None:
        self._match_service.delete_match(match_id)

    def matchup_preview(self, player_one_id: int, player_two_id: int) -> dict[str, Any]:
        if player_one_id == player_two_id:
            raise ValueError("Players must be different")

        matches = self._match_service.get_matches()
        player_one_payload = self._player_service.serialize_for_match_preview(player_one_id, matches)
        player_two_payload = self._player_service.serialize_for_match_preview(player_two_id, matches)
        head_to_head = self._player_service.build_head_to_head(player_one_id, player_two_id, matches)
        season_id = self._player_service.current_season_id()

        return {
            "playerOne": player_one_payload,
            "playerTwo": player_two_payload,
            "headToHead": head_to_head,
            "seasonId": season_id,
        }
