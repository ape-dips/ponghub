from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _load_environment_config() -> None:
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    load_dotenv(PROJECT_ROOT / ".env.development", override=False)
    load_dotenv(PROJECT_ROOT / "server" / ".env", override=False)


def _str_to_bool(value: str) -> bool:
    return value.strip().lower() in {"1", "true", "yes", "on"}


def get_bool_env(var_name: str, default: bool = False) -> bool:
    value = os.getenv(var_name)
    if value is None:
        return default
    return _str_to_bool(value)


def get_int_env(var_name: str, default: int) -> int:
    value = os.getenv(var_name)
    if value is None:
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return parsed if parsed > 0 else default


_load_environment_config()

SECRET_KEY = os.getenv("FLASK_SECRET_KEY", "ponghub-dev-secret-change-me")
DATA_DIR = os.getenv("PONGHUB_DATA_DIR")
SHARED_SECRET = (os.getenv("PONGHUB_SHARED_SECRET") or "").strip()
AUTH_HEADER_NAME = "X-Ponghub-Token"
AUTH_TOKEN_TTL_SECONDS = get_int_env("PONGHUB_AUTH_TOKEN_TTL_SECONDS", 604800)
ENABLE_TITLES = get_bool_env("ENABLE_TITLES", False)
PROTECTED_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def resolve_data_dir() -> Path:
    if DATA_DIR:
        candidate = Path(DATA_DIR).expanduser()
        if not candidate.is_absolute():
            return (PROJECT_ROOT / candidate).resolve()
        return candidate.resolve()
    return (PROJECT_ROOT / "data").resolve()


def is_debug_enabled() -> bool:
    return get_bool_env("FLASK_DEBUG", False)
