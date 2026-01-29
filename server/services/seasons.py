from __future__ import annotations

from typing import Any

from server.storage import JsonStorage

DEFAULT_MMR_CONFIG = {
    "initialRating": 400,
    "baseCoefficient": 32,
    "minMargin": 2,
    "maxMargin": 11,
}


class SeasonsService:
    def __init__(self, storage: JsonStorage) -> None:
        self._storage = storage
        self.seasons = self._load_seasons()

    def _load_seasons(self) -> list[dict[str, Any]]:
        records = self._storage.load_seasons()
        return [self._normalize_season(record) for record in records]

    def _normalize_season(self, season: dict[str, Any]) -> dict[str, Any]:
        normalized = dict(season)
        normalized["id"] = int(normalized.get("id", 0) or 0)
        name = normalized.get("name")
        normalized["name"] = str(name) if isinstance(name, str) and name.strip() else None
        normalized["startDate"] = normalized.get("startDate") if isinstance(normalized.get("startDate"), str) else None
        normalized["endDate"] = normalized.get("endDate") if isinstance(normalized.get("endDate"), str) else None
        normalized["isActive"] = bool(normalized.get("isActive", False))

        mmr_raw = normalized.get("mmr") if isinstance(normalized.get("mmr"), dict) else {}
        normalized["mmr"] = {
            "initialRating": int(mmr_raw.get("initialRating", DEFAULT_MMR_CONFIG["initialRating"]) or DEFAULT_MMR_CONFIG["initialRating"]),
            "baseCoefficient": int(mmr_raw.get("baseCoefficient", DEFAULT_MMR_CONFIG["baseCoefficient"]) or DEFAULT_MMR_CONFIG["baseCoefficient"]),
            "minMargin": int(mmr_raw.get("minMargin", DEFAULT_MMR_CONFIG["minMargin"]) or DEFAULT_MMR_CONFIG["minMargin"]),
            "maxMargin": int(mmr_raw.get("maxMargin", DEFAULT_MMR_CONFIG["maxMargin"]) or DEFAULT_MMR_CONFIG["maxMargin"]),
        }

        return normalized

    def list_seasons(self) -> list[dict[str, Any]]:
        return list(self.seasons)

    def get_active_season(self) -> dict[str, Any]:
        active = next((season for season in self.seasons if season.get("isActive")), None)
        if active is not None:
            return active
        if self.seasons:
            return self.seasons[-1]
        return {
            "id": 0,
            "name": None,
            "startDate": None,
            "endDate": None,
            "isActive": False,
            "mmr": dict(DEFAULT_MMR_CONFIG),
        }

    def get_mmr_config(self) -> dict[str, int]:
        season = self.get_active_season()
        mmr = season.get("mmr") if isinstance(season.get("mmr"), dict) else {}
        return {
            "initialRating": int(mmr.get("initialRating", DEFAULT_MMR_CONFIG["initialRating"]) or DEFAULT_MMR_CONFIG["initialRating"]),
            "baseCoefficient": int(mmr.get("baseCoefficient", DEFAULT_MMR_CONFIG["baseCoefficient"]) or DEFAULT_MMR_CONFIG["baseCoefficient"]),
            "minMargin": int(mmr.get("minMargin", DEFAULT_MMR_CONFIG["minMargin"]) or DEFAULT_MMR_CONFIG["minMargin"]),
            "maxMargin": int(mmr.get("maxMargin", DEFAULT_MMR_CONFIG["maxMargin"]) or DEFAULT_MMR_CONFIG["maxMargin"]),
        }
