from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable, List

from server import config

DATA_DIR = config.resolve_data_dir()
DATA_DIR.mkdir(parents=True, exist_ok=True)

PLAYERS_FILE = DATA_DIR / "players.json"
MATCHES_FILE = DATA_DIR / "matches.json"
ACHIEVEMENTS_FILE = DATA_DIR / "achievements.json"
SEASONS_FILE = DATA_DIR / "seasons.json"


class JsonStorage:
    """File-backed storage for players, matches, and achievements."""

    def __init__(self) -> None:
        self._ensure_seed_files()

    def _ensure_seed_files(self) -> None:
        if not PLAYERS_FILE.exists():
            self._initialize_json_file(PLAYERS_FILE, [])
        if not MATCHES_FILE.exists():
            self._initialize_json_file(MATCHES_FILE, [])
        if not ACHIEVEMENTS_FILE.exists():
            self._initialize_json_file(ACHIEVEMENTS_FILE, [])
        if not SEASONS_FILE.exists():
            self._initialize_json_file(SEASONS_FILE, [])

    def _initialize_json_file(self, path: Path, default: Any) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8") as file:
            json.dump(default, file, ensure_ascii=False, indent=2)

    def load_players(self) -> List[dict[str, Any]]:
        return self._load_list(PLAYERS_FILE, "players")

    def save_players(self, players: Iterable[dict[str, Any]]) -> None:
        self._write_list(PLAYERS_FILE, players)

    def load_matches(self) -> List[dict[str, Any]]:
        return self._load_list(MATCHES_FILE, "matches")

    def save_matches(self, matches: Iterable[dict[str, Any]]) -> None:
        self._write_list(MATCHES_FILE, matches)

    def load_achievements(self) -> list[dict[str, Any]]:
        return self._load_list(ACHIEVEMENTS_FILE, "achievements")

    def load_seasons(self) -> list[dict[str, Any]]:
        return self._load_list(SEASONS_FILE, "seasons")

    def save_seasons(self, seasons: Iterable[dict[str, Any]]) -> None:
        self._write_list(SEASONS_FILE, seasons)

    def _load_list(self, path: Path, label: str) -> list[dict[str, Any]]:
        try:
            with path.open("r", encoding="utf-8") as file:
                data = json.load(file)
        except FileNotFoundError:
            self._initialize_json_file(path, [])
            return []
        except json.JSONDecodeError as error:
            raise RuntimeError(f"Failed to parse {label}.json: {error}") from error

        if not isinstance(data, list):
            raise ValueError(f"{label}.json must contain a list")
        return data

    def _write_list(self, path: Path, records: Iterable[dict[str, Any]]) -> None:
        serialized = list(records)
        try:
            with path.open("w", encoding="utf-8") as file:
                json.dump(serialized, file, ensure_ascii=False, indent=2)
        except OSError as error:
            raise RuntimeError(str(error)) from error


storage = JsonStorage()
