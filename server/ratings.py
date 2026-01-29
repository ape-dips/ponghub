from __future__ import annotations

from typing import List

from server.services.seasons import SeasonsService
from server.storage import storage
_seasons_service = SeasonsService(storage)
_mmr_config = _seasons_service.get_mmr_config()

INITIAL_RATING = _mmr_config["initialRating"]
ELO_BASE_COEFFICIENT = _mmr_config["baseCoefficient"]
MIN_MARGIN_FOR_MULTIPLIER = _mmr_config["minMargin"]
MAX_MARGIN_FOR_MULTIPLIER = _mmr_config["maxMargin"]


def _get_margin_multiplier(scores: List[int]) -> float:
    if len(scores) != 2:
        return 1.0

    try:
        score_one = int(scores[0])
        score_two = int(scores[1])
    except (TypeError, ValueError):
        return 1.0

    raw_margin = abs(score_one - score_two)
    if raw_margin <= 0:
        return 1.0

    clamped_margin = min(max(raw_margin, MIN_MARGIN_FOR_MULTIPLIER), MAX_MARGIN_FOR_MULTIPLIER)
    range_span = MAX_MARGIN_FOR_MULTIPLIER - MIN_MARGIN_FOR_MULTIPLIER
    if range_span <= 0:
        return 1.0

    normalized = (clamped_margin - MIN_MARGIN_FOR_MULTIPLIER) / range_span
    return 1.0 + 0.5 * normalized


def adjusted_k_factor(scores: List[int]) -> float:
    return ELO_BASE_COEFFICIENT * _get_margin_multiplier(scores)
