from __future__ import annotations

from datetime import datetime


def parse_iso(iso_value: str) -> datetime:
    """Parse an ISO 8601 timestamp that always includes an offset."""

    return datetime.fromisoformat(iso_value)
