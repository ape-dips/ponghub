from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, Optional

from server.config import ENABLE_TITLES
from server.ratings import INITIAL_RATING, adjusted_k_factor
from server.utils import parse_iso

TITLE_DEFINITIONS: Dict[str, Dict[str, str]] = {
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

TITLE_PRIORITY = [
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


def compute_title_assignments(
    players: Iterable[dict[str, Any]],
    matches: Iterable[dict[str, Any]],
) -> dict[int, dict[str, Any]]:
    if not ENABLE_TITLES:
        return {}

    players = list(players)
    matches = list(matches)
    if not players or not matches:
        return {}

    player_metrics: dict[int, dict[str, Any]] = {}
    ratings: dict[int, float] = {player["id"]: float(INITIAL_RATING) for player in players}

    for player in players:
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
        matches,
        key=lambda match: (
            parse_iso(match.get("played_at", datetime.now(timezone.utc).isoformat())),
            match.get("id", 0),
        ),
    )

    latest_match_time: Optional[datetime] = None

    for match in ordered_matches:
        raw_timestamp = match.get("played_at")
        try:
            match_timestamp = parse_iso(raw_timestamp) if isinstance(raw_timestamp, str) else None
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

        adjusted_k = adjusted_k_factor([player_one_score, player_two_score])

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
        matches_played = data["matches"]
        wins = data["wins"]
        losses = data["losses"]
        win_rate = wins / matches_played if matches_played else 0.0
        recent_results = data["recent_results"]
        recent_win_rate = (
            sum(1 for result in recent_results if result) / len(recent_results)
            if recent_results
            else 0.0
        )
        avg_opponent_points = data["points_against"] / matches_played if matches_played else float("inf")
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
            "matches": matches_played,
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
                candidates.append(
                    (
                        metrics["point_diff"],
                        metrics["win_rate"],
                        metrics["matches"],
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
                if metrics["matches"] < 10:
                    continue
                candidates.append(
                    (
                        metrics["avg_opponent_points"],
                        metrics["matches"],
                        metrics["win_rate"],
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
                candidates.append(
                    (
                        -metrics["downtime_days"],
                        metrics["matches"],
                        -player_id,
                        player_id,
                    )
                )
            if candidates:
                candidates.sort()
                candidate_id = candidates[0][-1]

        elif title_id == "matrix-serve":
            candidates = []
            for player_id, metrics in derived_metrics.items():
                if player_id in assigned_players:
                    continue
                if metrics["matches"] < 5:
                    continue
                candidates.append(
                    (
                        metrics["dominant_ratio"],
                        metrics["matches"],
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
                if metrics["matches"] < 5:
                    continue
                candidates.append(
                    (
                        metrics["wins"],
                        metrics["dominant_wins"],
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
                candidates.append(
                    (
                        metrics["recent_win_rate"],
                        metrics["win_rate"],
                        metrics["matches"],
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
                candidates.append(
                    (
                        metrics["best_upset_gap"],
                        metrics["matches"],
                        metrics["win_rate"],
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

        if candidate_id is not None:
            register(title_id, candidate_id)

    return assignments
