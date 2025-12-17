from __future__ import annotations

from typing import Any, Callable

from flask import abort, jsonify, request

from server.controllers.matches import MatchController
from server.services.achievements import AchievementsService
from server.services.matches import MatchService
from server.services.players import PlayerService
from server.storage import storage

ACHIEVEMENTS_SERVICE = AchievementsService(storage)
PLAYER_SERVICE = PlayerService(storage, ACHIEVEMENTS_SERVICE)


# In-memory data is seeded from disk so the API can serve the existing records.
PLAYERS = PLAYER_SERVICE.players
MATCH_SERVICE = MatchService(storage, PLAYER_SERVICE)
MATCH_CONTROLLER = MatchController(MATCH_SERVICE, PLAYER_SERVICE)
MATCHES = MATCH_SERVICE.matches


PLAYER_SERVICE.ensure_profiles(MATCHES, persist=True)


def list_players():
    """Return the available players for quick frontend prototyping."""
    return jsonify(PLAYER_SERVICE.list_players())


def list_achievements():
    return jsonify(ACHIEVEMENTS_SERVICE.list_achievements())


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

    return ("", 204)


def list_matches():
    """Return match history sorted from newest to oldest."""

    return jsonify(MATCH_SERVICE.list_matches())


def _handle_match_operation(operation: Callable[[], Any], *, success_status: int) -> Any:
    try:
        result = operation()
    except LookupError as error:
        abort(404, str(error))
    except ValueError as error:
        abort(400, str(error))
    except RuntimeError as error:
        abort(500, str(error))

    if success_status == 204:
        return ("", 204)

    return jsonify(result), success_status


def matchup_preview():
    """Return aggregate stats for a proposed pairing."""

    player_one_id = request.args.get("player_one", type=int)
    player_two_id = request.args.get("player_two", type=int)

    if player_one_id is None or player_two_id is None:
        abort(400, "Both player_one and player_two query params are required")

    try:
        payload = MATCH_CONTROLLER.matchup_preview(player_one_id, player_two_id)
    except ValueError as error:
        abort(400, str(error))
    except LookupError:
        abort(404, "One or both players were not found")

    return jsonify(payload)


def record_match():
    """Record a match result in memory and return the created entry."""

    payload = request.get_json(silent=True) or {}
    return _handle_match_operation(lambda: MATCH_CONTROLLER.record_match(payload), success_status=201)


def update_match(match_id: int):
    payload = request.get_json(silent=True) or {}
    return _handle_match_operation(
        lambda: MATCH_CONTROLLER.update_match(match_id, payload),
        success_status=200,
    )


def delete_match(match_id: int):
    return _handle_match_operation(lambda: MATCH_CONTROLLER.delete_match(match_id), success_status=204)


if __name__ == "__main__":
    app.run(
        host=os.getenv("FLASK_RUN_HOST", "0.0.0.0"),
        port=int(os.getenv("FLASK_RUN_PORT", "5000")),
        debug=_get_bool_env("FLASK_DEBUG", False),
    )
