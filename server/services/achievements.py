from __future__ import annotations

from typing import Any, Dict, Optional

from server.storage import JsonStorage


class AchievementsService:
    """Loads and normalizes achievement definitions."""

    def __init__(self, storage: JsonStorage) -> None:
        self._storage = storage
        self._definitions = self._load_definitions()

    @property
    def definitions(self) -> Dict[str, Dict[str, Any]]:
        return self._definitions

    @property
    def identifiers(self) -> set[str]:
        return set(self._definitions.keys())

    def list_achievements(self) -> list[dict[str, Any]]:
        return sorted(self._definitions.values(), key=lambda item: item.get("id", ""))

    def sanitize_ids(self, raw_value: Any, *, valid_ids: Optional[set[str]] | None = None) -> list[str]:
        if valid_ids is None:
            valid_ids = self.identifiers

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

            if identifier not in valid_ids:
                continue

            sanitized.append(identifier)
            seen.add(identifier)

        return sanitized

    def refresh(self) -> None:
        self._definitions = self._load_definitions()

    def _load_definitions(self) -> Dict[str, Dict[str, Any]]:
        definitions: Dict[str, Dict[str, Any]] = {}
        for entry in self._storage.load_achievements():
            if not isinstance(entry, dict):
                continue

            raw_identifier = entry.get("id")
            if not isinstance(raw_identifier, str):
                continue

            identifier = raw_identifier.strip()
            if not identifier:
                continue

            definition: Dict[str, Any] = {"id": identifier}
            for key, value in entry.items():
                if key == "id":
                    continue
                definition[key] = value

            definitions[identifier] = definition

        return definitions
