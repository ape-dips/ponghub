from __future__ import annotations

from server.services.achievements import AchievementsService


class _StorageStub:
    def __init__(self) -> None:
        self.achievements = [
            {"id": "ace", "name": "First to 11"},
            {"id": "streak", "name": "Hot Streak"},
        ]

    def load_achievements(self) -> list[dict[str, object]]:
        return list(self.achievements)


def test_sanitize_ids_deduplicates_and_filters_invalid() -> None:
    service = AchievementsService(_StorageStub())

    sanitized = service.sanitize_ids(["ace", "", "ace", "unknown", "streak", 5])

    assert sanitized == ["ace", "streak"]


def test_list_achievements_returns_sorted_definitions() -> None:
    service = AchievementsService(_StorageStub())

    definitions = service.list_achievements()

    assert definitions == [
        {"id": "ace", "name": "First to 11"},
        {"id": "streak", "name": "Hot Streak"},
    ]
