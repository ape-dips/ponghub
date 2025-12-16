from __future__ import annotations

import hmac
from collections import deque
from datetime import datetime, timezone
from typing import Any, Optional

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from flask import abort, jsonify, request

from server import config
from server.storage import storage
from server.services.players import PlayerService
from server.services.matches import MatchService

AUTH_SHARED_SECRET = config.SHARED_SECRET
AUTH_HEADER_NAME = config.AUTH_HEADER_NAME
AUTH_TOKEN_TTL_SECONDS = config.AUTH_TOKEN_TTL_SECONDS
_serializer = URLSafeTimedSerializer(config.SECRET_KEY, salt="ponghub-auth")
PROTECTED_METHODS = set(config.PROTECTED_METHODS)
ENABLE_TITLES = config.ENABLE_TITLES

PLAYER_SERVICE = PlayerService(storage)


def _auth_enabled() -> bool:
    return bool(AUTH_SHARED_SECRET)


def _generate_auth_token() -> str:
    return _serializer.dumps({"type": "session"})


def _is_token_valid(token: str) -> bool:
    try:
        data = _serializer.loads(token, max_age=AUTH_TOKEN_TTL_SECONDS)
    except (BadSignature, SignatureExpired):
        return False
    return isinstance(data, dict) and data.get("type") == "session"


def _shared_secret_matches(candidate: str) -> bool:
    if not AUTH_SHARED_SECRET:
        return False
    return hmac.compare_digest(candidate, AUTH_SHARED_SECRET)


def _extract_auth_token() -> Optional[str]:
    header_token = request.headers.get(AUTH_HEADER_NAME)
    if header_token:
        return header_token.strip()
    authorization_header = request.headers.get("Authorization")
    if not authorization_header:
        return None
    scheme, _, value = authorization_header.partition(" ")
    if scheme.lower() != "bearer" or not value:
        return None
    return value.strip()


def _enforce_shared_secret() -> Optional[Any]:
    if not _auth_enabled():
        return None
    if request.method == "OPTIONS":
        return None
    endpoint = request.endpoint or ""
    if endpoint in {"auth_login", "auth.login"}:
        return None
    if request.method not in PROTECTED_METHODS:
        return None
    token = _extract_auth_token()
    if not token or not _is_token_valid(token):
        return jsonify({"error": "Unauthorized"}), 401
    return None
def auth_login() -> Any:
    if not _auth_enabled():
        return jsonify({"error": "Shared secret authentication is not configured"}), 503

    payload = request.get_json(silent=True) or {}
    raw_code = payload.get("code")
    if not isinstance(raw_code, str) or not raw_code.strip():
        return jsonify({"error": "Missing code"}), 400

    candidate = raw_code.strip()
    if not _shared_secret_matches(candidate):
        return jsonify({"error": "Invalid code"}), 401

    token = _generate_auth_token()
    return jsonify({"token": token})


# In-memory data is seeded from disk so the API can serve the existing records.
PLAYERS = PLAYER_SERVICE.players
MATCH_SERVICE = MatchService(storage, PLAYER_SERVICE)
MATCHES = MATCH_SERVICE.matches
TITLE_ASSIGNMENTS: dict[int, dict[str, Any]] = {}

INITIAL_RATING = 400
ELO_BASE_COEFFICIENT = 32
MIN_MARGIN_FOR_MULTIPLIER = 2
MAX_MARGIN_FOR_MULTIPLIER = 11

TITLE_DEFINITIONS: dict[str, dict[str, str]] = {
    "overclock": {
        "id": "overclock",
        "name": "Overclock",
        "description": "Spikes the tempo until paddles start overheating.",
    },
    "control-surge": {
        "id": "control-surge",
        "name": "Control Surge",
        "description": "Flips possession like a breaker panel during storms.",
    },
    "tempo-titan": {
        "id": "tempo-titan",
        "name": "Tempo Titan",
        "description": "Owns the rally rhythm like a metronome on caffeine.",
    },
    "sudden-death": {
        "id": "sudden-death",
        "name": "Sudden Death",
        "description": "Closes games with the heartbeat of a bomb defuser.",
    },
    "late-shift": {
        "id": "late-shift",
        "name": "Late Shift",
        "description": "Still laser-focused when the gym lights should be off.",
    },
    "afterglow": {
        "id": "afterglow",
        "name": "Afterglow",
        "description": "Turns every win into a slow-burn highlight reel.",
    },
    "quiet-menace": {
        "id": "quiet-menace",
        "name": "Quiet Menace",
        "description": "Lets the scoreboard deliver all the trash talk.",
    },
    "downtime": {
        "id": "downtime",
        "name": "Downtime",
        "description": "Stalls opponents into maintenance mode mid-rally.",
    },
    "matrix-serve": {
        "id": "matrix-serve",
        "name": "Matrix Serve",
        "description": "Bends spin angles you swear should be illegal.",
    },
    "spin-doctor": {
        "id": "spin-doctor",
        "name": "Spin Doctor",
        "description": "Prescribes dizzying rotation with zero bedside manner.",
    },
    "shadow-service": {
        "id": "shadow-service",
        "name": "Shadow Service",
        "description": "Serves vanish on toss and reappear on the baseline.",
    },
    "glitch-point": {
        "id": "glitch-point",
        "name": "Glitch Point",
        "description": "Wins rallies by exploiting physics buffer underruns.",
    },
    "rogue-paddle": {
        "id": "rogue-paddle",
        "name": "Rogue Paddle",
        "description": "Rolls in unscouted and rewrites the shot chart.",
    },
    "nullern": {
        "id": "nullern",
        "name": "Nullern",
        "description": "Hands out double zeros without breaking a grin.",
    },
    "baseline-bully": {
        "id": "baseline-bully",
        "name": "Baseline Bully",
        "description": "Plants at the edge and suffocates every counterattack.",
    },
    "error-410": {
        "id": "error-410",
        "name": "Error 410",
        "description": "Makes volleys disappear like content gone missing.",
    },
}

TITLE_PRIORITY: list[str] = [
    "overclock",
    "control-surge",
    "tempo-titan",
    "sudden-death",
    "late-shift",
    "afterglow",
    "quiet-menace",
    "downtime",
    "matrix-serve",
    "spin-doctor",
    "shadow-service",
    "glitch-point",
    "rogue-paddle",
    "nullern",
    "baseline-bully",
    "error-410",
]


def _get_margin_multiplier(scores: list[int]) -> float:
    if not isinstance(scores, list) or len(scores) != 2:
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


def _get_adjusted_k_factor(scores: list[int]) -> float:
    return ELO_BASE_COEFFICIENT * _get_margin_multiplier(scores)


def _compute_title_assignments() -> dict[int, dict[str, Any]]:
    if not ENABLE_TITLES:
        return {}

    if not PLAYERS or not MATCHES:
        return {}

    player_metrics: dict[int, dict[str, Any]] = {}
    ratings: dict[int, float] = {player["id"]: float(INITIAL_RATING) for player in PLAYERS}

    for player in PLAYERS:
        player_metrics[player["id"]] = {
            "matches": 0,
            "wins": 0,
            "losses": 0,
            "points_for": 0,
            "points_against": 0,
            "margin_sum": 0,
            "margin_wins": 0,
            "dominant_wins": 0,
            "close_matches_played": 0,
            "close_match_wins": 0,
            "glitch_wins": 0,
            "nullern_wins": 0,
            "long_rally_matches": 0,
            "long_rally_wins": 0,
            "recent_results": deque(maxlen=10),
            "current_win_streak": 0,
            "best_win_streak": 0,
            "first_match_at": None,
            "last_match_at": None,
            "last_loss_at": None,
            "previous_result": None,
            "bounce_back_wins": 0,
            "best_upset_gap": 0.0,
        }

    ordered_matches = sorted(
        MATCHES,
        key=lambda match: (
            _parse_iso(match.get("played_at", datetime.now(timezone.utc).isoformat())),
            match.get("id", 0),
        ),
    )

    latest_match_time: Optional[datetime] = None

    for match in ordered_matches:
        raw_timestamp = match.get("played_at")
        try:
            match_timestamp = _parse_iso(raw_timestamp) if isinstance(raw_timestamp, str) else None
        except ValueError:
            match_timestamp = None

        if match_timestamp is None:
            match_timestamp = datetime.now(timezone.utc)

        if latest_match_time is None or match_timestamp > latest_match_time:
            latest_match_time = match_timestamp

        players_in_match = match.get("players") or []
        scores = match.get("scores") or [0, 0]
        if len(players_in_match) != 2 or len(scores) != 2:
            continue

        player_one_id, player_two_id = players_in_match
        if player_one_id not in player_metrics or player_two_id not in player_metrics:
            continue

        winner_id = match.get("winner")
        if winner_id not in {player_one_id, player_two_id}:
            continue

        loser_id = player_two_id if winner_id == player_one_id else player_one_id

        player_one_score = int(scores[0])
        player_two_score = int(scores[1])

        player_one_data = player_metrics[player_one_id]
        player_two_data = player_metrics[player_two_id]

        for player_id, player_score, opponent_score, data in (
            (player_one_id, player_one_score, player_two_score, player_one_data),
            (player_two_id, player_two_score, player_one_score, player_two_data),
        ):
            data["matches"] += 1
            data["points_for"] += max(player_score, 0)
            data["points_against"] += max(opponent_score, 0)
            if data["first_match_at"] is None or match_timestamp < data["first_match_at"]:
                data["first_match_at"] = match_timestamp
            if data["last_match_at"] is None or match_timestamp > data["last_match_at"]:
                data["last_match_at"] = match_timestamp

        winner_data = player_metrics[winner_id]
        loser_data = player_metrics[loser_id]

        winner_score = player_one_score if winner_id == player_one_id else player_two_score
        loser_score = player_two_score if winner_id == player_one_id else player_one_score
        margin = winner_score - loser_score
        total_points = winner_score + loser_score

        winner_data["wins"] += 1
        loser_data["losses"] += 1

        winner_data["recent_results"].append(True)
        loser_data["recent_results"].append(False)

        winner_data["current_win_streak"] += 1
        if winner_data["current_win_streak"] > winner_data["best_win_streak"]:
            winner_data["best_win_streak"] = winner_data["current_win_streak"]
        loser_data["current_win_streak"] = 0

        loser_data["last_loss_at"] = match_timestamp

        if winner_data["previous_result"] == "loss":
            winner_data["bounce_back_wins"] += 1
        winner_data["previous_result"] = "win"
        loser_data["previous_result"] = "loss"

        if margin > 0:
            winner_data["margin_sum"] += margin
            winner_data["margin_wins"] += 1
            if margin >= 4:
                winner_data["dominant_wins"] += 1
            if abs(margin) == 2:
                winner_data["close_matches_played"] += 1
                winner_data["close_match_wins"] += 1
                loser_data["close_matches_played"] += 1
        else:
            # Should not happen for legitimate data but keep the loser aligned for close losses
            if abs(margin) == 2:
                loser_data["close_matches_played"] += 1

        if loser_score <= 2:
            winner_data["glitch_wins"] += 1
        if loser_score == 0:
            winner_data["nullern_wins"] += 1

        if total_points >= 21:
            winner_data["long_rally_wins"] += 1
            winner_data["long_rally_matches"] += 1
            loser_data["long_rally_matches"] += 1

        rating_before_one = ratings.get(player_one_id, float(INITIAL_RATING))
        rating_before_two = ratings.get(player_two_id, float(INITIAL_RATING))

        expected_one = 1 / (1 + 10 ** ((rating_before_two - rating_before_one) / 400))
        expected_two = 1 - expected_one

        actual_one = 1.0 if winner_id == player_one_id else 0.0
        actual_two = 1.0 - actual_one

        adjusted_k = _get_adjusted_k_factor([player_one_score, player_two_score])

        ratings[player_one_id] = rating_before_one + adjusted_k * (actual_one - expected_one)
        ratings[player_two_id] = rating_before_two + adjusted_k * (actual_two - expected_two)

        if winner_id == player_one_id and rating_before_one < rating_before_two:
            diff = rating_before_two - rating_before_one
            if diff > winner_data["best_upset_gap"]:
                winner_data["best_upset_gap"] = diff
        elif winner_id == player_two_id and rating_before_two < rating_before_one:
            diff = rating_before_one - rating_before_two
            if diff > winner_data["best_upset_gap"]:
                winner_data["best_upset_gap"] = diff

    if latest_match_time is None:
        return {}

    derived_metrics: dict[int, dict[str, Any]] = {}
    for player_id, data in player_metrics.items():
        matches = data["matches"]
        wins = data["wins"]
        losses = data["losses"]
        win_rate = wins / matches if matches else 0.0
        recent_results = data["recent_results"]
        recent_win_rate = (sum(1 for result in recent_results if result) / len(recent_results)) if recent_results else 0.0
        avg_opponent_points = data["points_against"] / matches if matches else float("inf")
        avg_margin = data["margin_sum"] / data["margin_wins"] if data["margin_wins"] else 0.0
        dominant_ratio = data["dominant_wins"] / wins if wins else 0.0
        close_win_rate = (
            data["close_match_wins"] / data["close_matches_played"]
            if data["close_matches_played"]
            else 0.0
        )
        long_rally_win_rate = (
            data["long_rally_wins"] / data["long_rally_matches"]
            if data["long_rally_matches"]
            else 0.0
        )

        if data["last_loss_at"] is None and data["first_match_at"] is not None:
            downtime_seconds = (latest_match_time - data["first_match_at"]).total_seconds()
        elif data["last_loss_at"] is not None:
            downtime_seconds = (latest_match_time - data["last_loss_at"]).total_seconds()
        else:
            downtime_seconds = 0.0

        downtime_days = downtime_seconds / 86400 if downtime_seconds > 0 else 0.0

        derived_metrics[player_id] = {
            "matches": matches,
            "wins": wins,
            "losses": losses,
            "win_rate": win_rate,
            "recent_win_rate": recent_win_rate,
            "avg_opponent_points": avg_opponent_points,
            "avg_margin": avg_margin,
            "dominant_ratio": dominant_ratio,
            "close_win_rate": close_win_rate,
            "glitch_wins": data["glitch_wins"],
            "nullern_wins": data["nullern_wins"],
            "long_rally_win_rate": long_rally_win_rate,
            "point_diff": data["points_for"] - data["points_against"],
            "current_win_streak": data["current_win_streak"],
            "best_win_streak": data["best_win_streak"],
            "downtime_days": downtime_days,
            "dominant_wins": data["dominant_wins"],
            "margin_wins": data["margin_wins"],
            "close_matches_played": data["close_matches_played"],
            "long_rally_matches": data["long_rally_matches"],
            "bounce_back_wins": data["bounce_back_wins"],
            "best_upset_gap": data["best_upset_gap"],
            "rating": ratings.get(player_id, float(INITIAL_RATING)),
            "rating_gain": ratings.get(player_id, float(INITIAL_RATING)) - INITIAL_RATING,
        }

    assignments: dict[int, dict[str, Any]] = {}
    assigned_players: set[int] = set()

    def register(title_id: str, player_id: Optional[int]) -> None:
        if player_id is None:
            return
        assigned_players.add(player_id)
        assignments[player_id] = dict(TITLE_DEFINITIONS[title_id])

    for title_id in TITLE_PRIORITY:
        candidate_id: Optional[int] = None

        if title_id == "overclock":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 10:
                    continue
                candidates.append(
                    (
                        metrics["win_rate"],
                        metrics["matches"],
                        metrics["rating"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "control-surge":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 5:
                    continue
                candidates.append(
                    (
                        metrics["rating_gain"],
                        metrics["matches"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "tempo-titan":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["current_win_streak"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["current_win_streak"],
                        metrics["best_win_streak"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "sudden-death":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["margin_wins"] < 3:
                    continue
                candidates.append(
                    (
                        metrics["avg_margin"],
                        metrics["margin_wins"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "late-shift":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["matches"],
                        metrics["wins"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "afterglow":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                recent_count = len(player_metrics[player_id]["recent_results"])
                if recent_count < 5:
                    continue
                candidates.append(
                    (
                        metrics["recent_win_rate"],
                        recent_count,
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "quiet-menace":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 10 or metrics["win_rate"] <= 0.5:
                    continue
                candidates.append(
                    (
                        metrics["avg_opponent_points"],
                        -metrics["win_rate"],
                        -metrics["matches"],
                        player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort()
                candidate_id = candidates[0][-1]

        elif title_id == "downtime":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 3:
                    continue
                candidates.append(
                    (
                        metrics["downtime_days"],
                        metrics["win_rate"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "matrix-serve":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["wins"] < 5 or metrics["dominant_wins"] < 3:
                    continue
                candidates.append(
                    (
                        metrics["dominant_ratio"],
                        metrics["dominant_wins"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "spin-doctor":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 8:
                    continue
                candidates.append(
                    (
                        metrics["point_diff"],
                        metrics["matches"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "shadow-service":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["close_matches_played"] < 3:
                    continue
                candidates.append(
                    (
                        metrics["close_win_rate"],
                        metrics["close_matches_played"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "glitch-point":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["glitch_wins"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["glitch_wins"],
                        metrics["win_rate"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "rogue-paddle":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["best_upset_gap"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["best_upset_gap"],
                        metrics["win_rate"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "nullern":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["nullern_wins"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["nullern_wins"],
                        metrics["win_rate"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "baseline-bully":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["long_rally_matches"] < 3:
                    continue
                candidates.append(
                    (
                        metrics["long_rally_win_rate"],
                        metrics["long_rally_matches"],
                        metrics["win_rate"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        elif title_id == "error-410":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["bounce_back_wins"] <= 0:
                    continue
                candidates.append(
                    (
                        metrics["bounce_back_wins"],
                        metrics["win_rate"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort(reverse=True)
                candidate_id = candidates[0][-1]

        register(title_id, candidate_id)

    return assignments


def _refresh_title_assignments() -> None:
    global TITLE_ASSIGNMENTS
    if not ENABLE_TITLES:
        TITLE_ASSIGNMENTS = {}
        PLAYER_SERVICE.assign_titles(TITLE_ASSIGNMENTS)
        return

    assignments = _compute_title_assignments()
    TITLE_ASSIGNMENTS = assignments
    PLAYER_SERVICE.assign_titles(assignments)

def _parse_iso(iso_value: str) -> datetime:
    """Parse an ISO 8601 timestamp that always includes an offset."""

    return datetime.fromisoformat(iso_value)


PLAYER_SERVICE.ensure_profiles(MATCHES, persist=True)
_refresh_title_assignments()


def list_players():
    """Return the available players for quick frontend prototyping."""
    return jsonify(PLAYER_SERVICE.list_players())


def list_achievements():
    return jsonify(PLAYER_SERVICE.list_achievements())


def create_player():
    payload = request.get_json(silent=True) or {}

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "Name must be provided")

    try:
        created = PLAYER_SERVICE.create_player(name)
        PLAYER_SERVICE.ensure_profiles(MATCHES, persist=True)
    except ValueError:
        abort(409, "A player with that name already exists")
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(created), 201


def update_player(player_id: int):
    payload = request.get_json(silent=True) or {}

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "Name must be provided")

    try:
        updated = PLAYER_SERVICE.update_player(player_id, name)
        PLAYER_SERVICE.ensure_profiles(MATCHES, persist=True)
    except LookupError:
        abort(404, "Player not found")
    except ValueError:
        abort(409, "A player with that name already exists")
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(updated)


def delete_player(player_id: int):
    if any(player_id in match["players"] for match in MATCHES):
        abort(409, "Cannot delete a player that has recorded matches")

    try:
        PLAYER_SERVICE.delete_player(player_id)
        PLAYER_SERVICE.ensure_profiles(MATCHES, persist=True)
    except LookupError:
        abort(404, "Player not found")
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return ("", 204)


def list_matches():
    """Return match history sorted from newest to oldest."""

    return jsonify(MATCH_SERVICE.list_matches())


def matchup_preview():
    """Return aggregate stats for a proposed pairing."""

    player_one_id = request.args.get("player_one", type=int)
    player_two_id = request.args.get("player_two", type=int)

    if player_one_id is None or player_two_id is None:
        abort(400, "Both player_one and player_two query params are required")

    if player_one_id == player_two_id:
        abort(400, "Players must be different")

    try:
        player_one_payload = PLAYER_SERVICE.serialize_for_match_preview(player_one_id, MATCHES)
        player_two_payload = PLAYER_SERVICE.serialize_for_match_preview(player_two_id, MATCHES)
        head_to_head = PLAYER_SERVICE.build_head_to_head(player_one_id, player_two_id, MATCHES)
    except LookupError:
        abort(404, "One or both players were not found")

    response = {
        "playerOne": player_one_payload,
        "playerTwo": player_two_payload,
        "headToHead": head_to_head,
    }

    return jsonify(response)


def record_match():
    """Record a match result in memory and return the created entry."""

    payload = request.get_json(silent=True) or {}

    try:
        match = MATCH_SERVICE.record_match(payload)
    except LookupError as error:
        abort(404, str(error))
    except ValueError as error:
        abort(400, str(error))
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(match), 201


def update_match(match_id: int):
    payload = request.get_json(silent=True) or {}

    try:
        match = MATCH_SERVICE.update_match(match_id, payload)
    except LookupError as error:
        abort(404, str(error))
    except ValueError as error:
        abort(400, str(error))
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(match)


def delete_match(match_id: int):
    try:
        MATCH_SERVICE.delete_match(match_id)
    except LookupError as error:
        abort(404, str(error))
    except RuntimeError as error:
        abort(500, str(error))

    _refresh_title_assignments()

    return ("", 204)


if __name__ == "__main__":
    app.run(
        host=os.getenv("FLASK_RUN_HOST", "0.0.0.0"),
        port=int(os.getenv("FLASK_RUN_PORT", "5000")),
        debug=_get_bool_env("FLASK_DEBUG", False),
    )
