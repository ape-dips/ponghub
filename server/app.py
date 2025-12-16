from __future__ import annotations

import json
import os
import hmac
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from dotenv import load_dotenv

from flask import Flask, abort, jsonify, request
from flask_cors import CORS

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _load_environment_config() -> None:
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    load_dotenv(PROJECT_ROOT / ".env.development", override=False)
    load_dotenv(PROJECT_ROOT / "server" / ".env", override=False)


_load_environment_config()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.getenv("FLASK_SECRET_KEY", "ponghub-dev-secret-change-me")
CORS(app, resources={r"/*": {"origins": ["http://localhost:3000", "http://127.0.0.1:3000"]}})


def _resolve_data_dir() -> Path:
    env_value = os.getenv("PONGHUB_DATA_DIR")
    if env_value:
        candidate = Path(env_value).expanduser()
        if not candidate.is_absolute():
            return (PROJECT_ROOT / candidate).resolve()
        return candidate.resolve()
    return (PROJECT_ROOT / "data").resolve()


DATA_DIR = _resolve_data_dir()
DATA_DIR.mkdir(parents=True, exist_ok=True)

PLAYERS_FILE = DATA_DIR / "players.json"
MATCHES_FILE = DATA_DIR / "matches.json"
ACHIEVEMENTS_FILE = DATA_DIR / "achievements.json"

PLAYERS_NEED_PERSIST = False


def _get_bool_env(var_name: str, default: bool = False) -> bool:
    value = os.getenv(var_name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


ENABLE_TITLES = _get_bool_env("ENABLE_TITLES", False)


def _get_int_env(var_name: str, default: int) -> int:
    value = os.getenv(var_name)
    if value is None:
        return default
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return parsed if parsed > 0 else default

_raw_shared_secret = os.getenv("PONGHUB_SHARED_SECRET")
AUTH_SHARED_SECRET = _raw_shared_secret.strip() if _raw_shared_secret else ""
AUTH_HEADER_NAME = "X-Ponghub-Token"
AUTH_TOKEN_TTL_SECONDS = _get_int_env("PONGHUB_AUTH_TOKEN_TTL_SECONDS", 604800)
_serializer = URLSafeTimedSerializer(app.config["SECRET_KEY"], salt="ponghub-auth")
PROTECTED_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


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


@app.before_request
def _enforce_shared_secret() -> Optional[Any]:
    if not _auth_enabled():
        return None
    if request.method == "OPTIONS":
        return None
    if request.endpoint in {"auth_login"}:
        return None
    if request.method not in PROTECTED_METHODS:
        return None
    token = _extract_auth_token()
    if not token or not _is_token_valid(token):
        return jsonify({"error": "Unauthorized"}), 401
    return None


@app.post("/auth/login")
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


def _initialize_json_file(path: Path, default: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as file:
        json.dump(default, file, ensure_ascii=False, indent=2)


def _load_players() -> list[dict[str, Any]]:
    global PLAYERS_NEED_PERSIST
    try:
        with PLAYERS_FILE.open("r", encoding="utf-8") as file:
            data = json.load(file)
        if not isinstance(data, list):
            raise ValueError("players.json must contain a list of players")
        normalized_players: list[dict[str, Any]] = []
        for player in data:
            normalized = _normalize_player_record(player)
            if normalized != player:
                PLAYERS_NEED_PERSIST = True
            normalized_players.append(normalized)
        return normalized_players
    except FileNotFoundError:
        print("players.json not found; initializing empty roster file")
        _initialize_json_file(PLAYERS_FILE, [])
        return []
    except json.JSONDecodeError as error:
        raise RuntimeError(f"Failed to parse players.json: {error}") from error


def _load_matches() -> list[dict[str, Any]]:
    try:
        with MATCHES_FILE.open("r", encoding="utf-8") as file:
            data = json.load(file)
        if not isinstance(data, list):
            raise ValueError("matches.json must contain a list of matches")
        return data
    except FileNotFoundError:
        print("matches.json not found; initializing empty log file")
        _initialize_json_file(MATCHES_FILE, [])
        return []
    except json.JSONDecodeError as error:
        raise RuntimeError(f"Failed to parse matches.json: {error}") from error


def _load_achievements() -> dict[str, dict[str, Any]]:
    try:
        with ACHIEVEMENTS_FILE.open("r", encoding="utf-8") as file:
            data = json.load(file)
    except FileNotFoundError:
        print("achievements.json not found; initializing empty catalog file")
        _initialize_json_file(ACHIEVEMENTS_FILE, [])
        return {}
    except json.JSONDecodeError as error:
        raise RuntimeError(f"Failed to parse achievements.json: {error}") from error

    if not isinstance(data, list):
        raise ValueError("achievements.json must contain a list of achievement definitions")

    definitions: dict[str, dict[str, Any]] = {}
    for entry in data:
        if not isinstance(entry, dict):
            continue
        raw_identifier = entry.get("id")
        if not isinstance(raw_identifier, str):
            continue
        identifier = raw_identifier.strip()
        if not identifier:
            continue

        definition = {"id": identifier}
        for key, value in entry.items():
            if key == "id":
                continue
            definition[key] = value

        definitions[identifier] = definition

    return definitions


def _default_stats() -> dict[str, Any]:
    return {
        "matchesPlayed": 0,
        "wins": 0,
        "losses": 0,
    }


def _sanitize_achievement_ids(raw_value: Any, valid_ids: Optional[set[str]] = None) -> list[str]:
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

        if valid_ids is not None and identifier not in valid_ids:
            continue

        sanitized.append(identifier)
        seen.add(identifier)

    return sanitized


def _normalize_player_record(player: dict[str, Any]) -> dict[str, Any]:
    normalized = dict(player)

    if "title" in normalized:
        normalized.pop("title")

    stats = normalized.get("stats")
    if isinstance(stats, dict):
        matches_played = int(stats.get("matchesPlayed", 0) or 0)
        wins = int(stats.get("wins", 0) or 0)
        losses = int(stats.get("losses", 0) or 0)
        normalized["stats"] = {
            "matchesPlayed": max(matches_played, 0),
            "wins": max(wins, 0),
            "losses": max(losses, 0),
        }
    else:
        normalized["stats"] = _default_stats()

    valid_achievement_ids = set(globals().get("ACHIEVEMENTS", {}).keys())
    normalized["achievement_unlocked"] = _sanitize_achievement_ids(
        normalized.get("achievement_unlocked"), valid_achievement_ids
    )

    return normalized


# In-memory data is seeded from disk so the API can serve the existing records.
ACHIEVEMENTS = _load_achievements()
PLAYERS = _load_players()
MATCHES = _load_matches()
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
        return

    TITLE_ASSIGNMENTS = _compute_title_assignments()


def _save_players() -> None:
    try:
        with PLAYERS_FILE.open("w", encoding="utf-8") as file:
            json.dump(PLAYERS, file, ensure_ascii=False, indent=4)
            file.write("\n")
    except OSError as error:
        raise RuntimeError(f"Failed to persist players.json: {error}") from error


def _save_matches() -> None:
    try:
        with MATCHES_FILE.open("w", encoding="utf-8") as file:
            json.dump(MATCHES, file, indent=4)
            file.write("\n")
    except OSError as error:
        raise RuntimeError(f"Failed to persist matches.json: {error}") from error


def _player_index() -> dict[int, dict[str, Any]]:
    return {player["id"]: player for player in PLAYERS}


def _lookup_player(player_id: int) -> Optional[dict[str, Any]]:
    return _player_index().get(player_id)


def _next_player_id() -> int:
    if not PLAYERS:
        return 1
    return max(player["id"] for player in PLAYERS) + 1


def _scores_by_player(match: dict[str, Any]) -> dict[int, int]:
    player_ids = match["players"]
    scores = match["scores"]
    return {player_ids[index]: scores[index] for index in range(len(player_ids))}


def _next_match_id() -> int:
    if not MATCHES:
        return 1
    return max(match["id"] for match in MATCHES) + 1


def _parse_iso(iso_value: str) -> datetime:
    """Parse an ISO 8601 timestamp that always includes an offset."""

    return datetime.fromisoformat(iso_value)


def _validate_match_payload(payload: dict[str, Any]) -> tuple[int, int, int, list[int]]:
    player_one_id = payload.get("playerOneId")
    player_two_id = payload.get("playerTwoId")
    scores = payload.get("scores")

    if not all(isinstance(value, int) for value in [player_one_id, player_two_id]):
        abort(400, "playerOneId and playerTwoId must be provided as integers")

    if player_one_id == player_two_id:
        abort(400, "playerOneId and playerTwoId must be different")

    winner_lookup = payload.get("winnerId")
    if not isinstance(winner_lookup, int):
        abort(400, "winnerId must be provided as an integer")

    if winner_lookup not in {player_one_id, player_two_id}:
        abort(400, "winnerId must belong to one of the players")

    if (
        not isinstance(scores, list)
        or len(scores) != 2
        or not all(isinstance(value, int) for value in scores)
    ):
        abort(400, "scores must be provided as a list of exactly two integers")

    if any(value < 0 for value in scores):
        abort(400, "scores cannot be negative")

    if scores[0] == scores[1]:
        abort(400, "Matches cannot end in a tie")

    if _lookup_player(player_one_id) is None or _lookup_player(player_two_id) is None:
        abort(404, "One or both players were not found")

    winner_index = 0 if winner_lookup == player_one_id else 1

    if scores[winner_index] <= scores[1 - winner_index]:
        abort(400, "Winner must have the higher score")

    if max(scores) < 11:
        abort(400, "Matches go to at least 11 points in table tennis")

    if abs(scores[0] - scores[1]) < 2:
        abort(400, "Matches must be won by at least two points")

    return player_one_id, player_two_id, winner_lookup, [int(scores[0]), int(scores[1])]


def _player_matches(player_id: int, matches: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    return [match for match in matches if player_id in match["players"]]


def _build_player_stats(player_id: int) -> dict[str, Any]:
    player_matches = _player_matches(player_id, MATCHES)
    wins = sum(1 for match in player_matches if match["winner"] == player_id)
    losses = len(player_matches) - wins

    last_game = None
    if player_matches:
        latest = max(player_matches, key=lambda match: _parse_iso(match["played_at"]))
        opponent_id = next(pid for pid in latest["players"] if pid != player_id)
        opponent = _lookup_player(opponent_id)
        opponent_serialized = _serialize_player(opponent) if opponent else None
        scores = _scores_by_player(latest)
        last_game = {
            "matchId": latest["id"],
            "playedAt": latest["played_at"],
            "opponent": opponent,
            "didWin": latest["winner"] == player_id,
            "playerScore": scores.get(player_id),
            "opponentScore": scores.get(opponent_id),
        }
        if opponent_serialized is not None:
            last_game["opponent"] = opponent_serialized

    return {
        "wins": wins,
        "losses": losses,
        "lastGame": last_game,
    }


def _build_head_to_head(player_one_id: int, player_two_id: int) -> dict[str, Any]:
    meetings = [
        match
        for match in MATCHES
        if set(match["players"]) == {player_one_id, player_two_id}
    ]

    player_one_wins = sum(1 for match in meetings if match["winner"] == player_one_id)
    player_two_wins = sum(1 for match in meetings if match["winner"] == player_two_id)

    last_game = None
    if meetings:
        latest = max(meetings, key=lambda match: _parse_iso(match["played_at"]))
        winner = _lookup_player(latest["winner"])
        scores_map = _scores_by_player(latest)
        last_game = {
            "matchId": latest["id"],
            "playedAt": latest["played_at"],
            "winnerId": latest["winner"],
            "winnerName": winner["name"] if winner else "Unknown",
            "scores": [
                scores_map.get(player_one_id, 0),
                scores_map.get(player_two_id, 0),
            ],
        }

    return {
        "totalMatches": len(meetings),
        "playerOneWins": player_one_wins,
        "playerTwoWins": player_two_wins,
        "lastGame": last_game,
    }


def _derive_stats_snapshot(player_id: int) -> dict[str, Any]:
    computed = _build_player_stats(player_id)
    wins = int(computed["wins"])
    losses = int(computed["losses"])
    matches_played = wins + losses

    return {
        "matchesPlayed": matches_played,
        "wins": wins,
        "losses": losses,
    }


def _rebuild_player_profiles(persist: bool = False) -> None:
    """Ensure stored player metadata reflects current match history."""

    global PLAYERS_NEED_PERSIST
    changed = False
    for player in PLAYERS:
        latest_stats = _derive_stats_snapshot(player["id"])
        if player.get("stats") != latest_stats:
            player["stats"] = latest_stats
            changed = True

        valid_ids = set(ACHIEVEMENTS.keys())
        sanitized_achievements = _sanitize_achievement_ids(
            player.get("achievement_unlocked"), valid_ids
        )
        if player.get("achievement_unlocked") != sanitized_achievements:
            player["achievement_unlocked"] = sanitized_achievements
            changed = True

        if "achievements" in player:
            player.pop("achievements")
            changed = True

        if "title" in player:
            player.pop("title")
            changed = True

    if persist and (changed or PLAYERS_NEED_PERSIST):
        _save_players()
        PLAYERS_NEED_PERSIST = False

def _title_for_player(player_id: int) -> Optional[dict[str, Any]]:
    if not ENABLE_TITLES:
        return None

    title_entry = TITLE_ASSIGNMENTS.get(player_id)
    if not title_entry:
        return None

    serialized = dict(title_entry)
    serialized.setdefault("owner", player_id)
    return serialized


def _serialize_player(player: dict[str, Any]) -> dict[str, Any]:
    stats = player.get("stats") or _default_stats()

    wins = int(stats.get("wins", 0) or 0)
    losses = int(stats.get("losses", 0) or 0)
    matches_played = int(stats.get("matchesPlayed", wins + losses) or 0)
    if matches_played != wins + losses:
        matches_played = wins + losses

    win_rate = wins / matches_played if matches_played else 0.0

    valid_ids = set(ACHIEVEMENTS.keys())
    achievement_ids = _sanitize_achievement_ids(player.get("achievement_unlocked"), valid_ids)
    achievement_definitions = [
        dict(ACHIEVEMENTS[identifier])
        for identifier in achievement_ids
        if identifier in ACHIEVEMENTS
    ]

    return {
        "id": player["id"],
        "name": player["name"],
        "stats": {
            "matchesPlayed": matches_played,
            "wins": wins,
            "losses": losses,
            "winRate": round(win_rate, 4),
        },
        "achievement_unlocked": achievement_ids,
        "achievements": achievement_definitions,
        "title": _title_for_player(player["id"]),
    }


_rebuild_player_profiles(persist=True)
_refresh_title_assignments()


@app.get("/players")
def list_players():
    """Return the available players for quick frontend prototyping."""
    serialized = [_serialize_player(player) for player in PLAYERS]
    return jsonify(serialized)


@app.get("/achievements")
def list_achievements():
    definitions = sorted(ACHIEVEMENTS.values(), key=lambda item: item.get("id", ""))
    return jsonify(definitions)


@app.post("/players")
def create_player():
    payload = request.get_json(silent=True) or {}

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "name must be provided as a non-empty string")

    trimmed_name = name.strip()
    if any(player["name"].casefold() == trimmed_name.casefold() for player in PLAYERS):
        abort(409, "A player with that name already exists")

    player = {
        "id": _next_player_id(),
        "name": trimmed_name,
        "stats": _default_stats(),
        "achievement_unlocked": [],
    }
    PLAYERS.append(player)

    try:
        _save_players()
    except RuntimeError as error:
        PLAYERS.pop()
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(_serialize_player(player)), 201


@app.put("/players/<int:player_id>")
def update_player(player_id: int):
    payload = request.get_json(silent=True) or {}

    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        abort(400, "name must be provided as a non-empty string")

    player = next((player for player in PLAYERS if player["id"] == player_id), None)
    if player is None:
        abort(404, "Player was not found")

    trimmed_name = name.strip()

    if any(
        other_player["id"] != player_id
        and other_player["name"].casefold() == trimmed_name.casefold()
        for other_player in PLAYERS
    ):
        abort(409, "Another player already uses that name")

    previous_name = player["name"]
    player["name"] = trimmed_name

    try:
        _save_players()
    except RuntimeError as error:
        player["name"] = previous_name
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(_serialize_player(player))


@app.delete("/players/<int:player_id>")
def delete_player(player_id: int):
    player_index = next((index for index, player in enumerate(PLAYERS) if player["id"] == player_id), None)
    if player_index is None:
        abort(404, "Player was not found")

    if any(player_id in match["players"] for match in MATCHES):
        abort(409, "Cannot delete a player that has recorded matches")

    removed_player = PLAYERS.pop(player_index)

    try:
        _save_players()
    except RuntimeError as error:
        PLAYERS.insert(player_index, removed_player)
        abort(500, str(error))

    _refresh_title_assignments()

    return ("", 204)


@app.get("/matches")
def list_matches():
    """Return match history sorted from newest to oldest."""

    sorted_matches = sorted(
        MATCHES,
        key=lambda match: _parse_iso(match["played_at"]),
        reverse=True,
    )
    return jsonify(sorted_matches)


@app.get("/matchup")
def matchup_preview():
    """Return aggregate stats for a proposed pairing."""

    player_one_id = request.args.get("player_one", type=int)
    player_two_id = request.args.get("player_two", type=int)

    if player_one_id is None or player_two_id is None:
        abort(400, "Both player_one and player_two query params are required")

    if player_one_id == player_two_id:
        abort(400, "Players must be different")

    player_one = _lookup_player(player_one_id)
    player_two = _lookup_player(player_two_id)

    if player_one is None or player_two is None:
        abort(404, "One or both players were not found")

    player_one_payload = _serialize_player(player_one)
    player_two_payload = _serialize_player(player_two)

    response = {
        "playerOne": {
            **player_one_payload,
            "stats": _build_player_stats(player_one_id),
        },
        "playerTwo": {
            **player_two_payload,
            "stats": _build_player_stats(player_two_id),
        },
        "headToHead": _build_head_to_head(player_one_id, player_two_id),
    }

    return jsonify(response)


@app.post("/matches")
def record_match():
    """Record a match result in memory and return the created entry."""

    payload = request.get_json(silent=True) or {}

    player_one_id, player_two_id, winner_lookup, scores = _validate_match_payload(payload)

    played_at = datetime.now(timezone.utc).isoformat()

    match = {
        "id": _next_match_id(),
        "played_at": played_at,
        "players": [player_one_id, player_two_id],
        "winner": winner_lookup,
        "scores": scores,
    }

    MATCHES.append(match)

    try:
        _save_matches()
    except RuntimeError as error:
        MATCHES.pop()
        _rebuild_player_profiles(persist=False)
        abort(500, str(error))

    try:
        _rebuild_player_profiles(persist=False)
        _save_players()
    except RuntimeError as error:
        MATCHES.pop()
        try:
            _save_matches()
        except RuntimeError:
            pass
        _rebuild_player_profiles(persist=False)
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(match), 201


@app.put("/matches/<int:match_id>")
def update_match(match_id: int):
    payload = request.get_json(silent=True) or {}

    match = next((item for item in MATCHES if item["id"] == match_id), None)
    if match is None:
        abort(404, "Match was not found")

    player_one_id, player_two_id, winner_lookup, scores = _validate_match_payload(payload)

    previous_state = {
        "players": match["players"][:],
        "scores": match["scores"][:],
        "winner": match["winner"],
        "played_at": match["played_at"],
    }

    match["players"] = [player_one_id, player_two_id]
    match["scores"] = scores
    match["winner"] = winner_lookup

    if "playedAt" in payload or "played_at" in payload:
        played_at_value = payload.get("playedAt", payload.get("played_at"))
        if not isinstance(played_at_value, str):
            abort(400, "playedAt must be an ISO 8601 string when provided")
        try:
            _parse_iso(played_at_value)
        except ValueError as error:
            abort(400, f"Invalid playedAt timestamp: {error}")
        match["played_at"] = played_at_value

    try:
        _save_matches()
    except RuntimeError as error:
        match["players"] = previous_state["players"]
        match["scores"] = previous_state["scores"]
        match["winner"] = previous_state["winner"]
        match["played_at"] = previous_state["played_at"]
        _rebuild_player_profiles(persist=False)
        abort(500, str(error))

    try:
        _rebuild_player_profiles(persist=False)
        _save_players()
    except RuntimeError as error:
        match["players"] = previous_state["players"]
        match["scores"] = previous_state["scores"]
        match["winner"] = previous_state["winner"]
        match["played_at"] = previous_state["played_at"]
        try:
            _save_matches()
        except RuntimeError:
            pass
        _rebuild_player_profiles(persist=False)
        abort(500, str(error))

    _refresh_title_assignments()

    return jsonify(match)


@app.delete("/matches/<int:match_id>")
def delete_match(match_id: int):
    match_index = next((index for index, match in enumerate(MATCHES) if match["id"] == match_id), None)
    if match_index is None:
        abort(404, "Match was not found")

    removed_match = MATCHES.pop(match_index)

    try:
        _save_matches()
    except RuntimeError as error:
        MATCHES.insert(match_index, removed_match)
        abort(500, str(error))

    try:
        _rebuild_player_profiles(persist=False)
        _save_players()
    except RuntimeError as error:
        MATCHES.insert(match_index, removed_match)
        try:
            _save_matches()
        except RuntimeError:
            pass
        _rebuild_player_profiles(persist=False)
        abort(500, str(error))

    _refresh_title_assignments()

    return ("", 204)


if __name__ == "__main__":
    app.run(
        host=os.getenv("FLASK_RUN_HOST", "0.0.0.0"),
        port=int(os.getenv("FLASK_RUN_PORT", "5000")),
        debug=_get_bool_env("FLASK_DEBUG", False),
    )
