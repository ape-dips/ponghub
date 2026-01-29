from __future__ import annotations

import copy
import sys
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from server.services.achievements import AchievementsService
from server.services.players import PlayerService
from server.services.seasons import SeasonsService


class InMemoryJsonStorage:
    """Simple in-memory stand-in for JsonStorage used in tests."""

    def __init__(
        self,
        *,
        players: list[dict[str, object]] | None = None,
        matches: list[dict[str, object]] | None = None,
        achievements: list[dict[str, object]] | None = None,
    ) -> None:
        self.players_data = copy.deepcopy(players or [])
        self.matches_data = copy.deepcopy(matches or [])
        self.achievements_data = copy.deepcopy(achievements or [])

    def load_players(self) -> list[dict[str, object]]:
        return copy.deepcopy(self.players_data)

    def save_players(self, players: list[dict[str, object]]) -> None:
        self.players_data = copy.deepcopy(list(players))

    def load_matches(self) -> list[dict[str, object]]:
        return copy.deepcopy(self.matches_data)

    def save_matches(self, matches: list[dict[str, object]]) -> None:
        self.matches_data = copy.deepcopy(list(matches))

    def load_achievements(self) -> list[dict[str, object]]:
        return copy.deepcopy(self.achievements_data)


@pytest.fixture()
def storage() -> InMemoryJsonStorage:
    """Provide storage seeded with players, matches, and achievements."""

    return InMemoryJsonStorage(
        players=[
            {
                "id": 1,
                "name": "Alice",
                "title": "Champion",
                "seasons": {
                    "1": {"matchesPlayed": 12, "wins": 8, "losses": 4},
                },
                "achievement_unlocked": ["ace", "ace", "unknown", 2],
            },
            {
                "id": 2,
                "name": "Bob",
                "seasons": {
                    "1": {"matchesPlayed": 1, "wins": 1, "losses": 0},
                },
                "achievement_unlocked": [],
            },
        ],
        achievements=[
            {"id": "ace", "name": "First to 11"},
            {"id": "streak", "name": "Hot Streak"},
        ],
    )


@pytest.fixture()
def achievements_service(storage: InMemoryJsonStorage) -> AchievementsService:
    return AchievementsService(storage)


@pytest.fixture()
def seasons_service(storage: InMemoryJsonStorage) -> SeasonsService:
    return SeasonsService(storage)


@pytest.fixture()
def player_service(
    storage: InMemoryJsonStorage,
    achievements_service: AchievementsService,
    seasons_service: SeasonsService,
) -> PlayerService:
    return PlayerService(storage, achievements_service, seasons_service)
