from __future__ import annotations

from typing import TYPE_CHECKING

from flask import Blueprint, abort, jsonify, request

if TYPE_CHECKING:
    from server.services.achievements import AchievementsService
    from server.services.matches import MatchService
    from server.services.players import PlayerService


def create_blueprint(
    player_service: "PlayerService",
    match_service: "MatchService",
    achievements_service: "AchievementsService",
) -> Blueprint:
    blueprint = Blueprint("players", __name__)

    @blueprint.get("/players")
    def list_players():
        return jsonify(player_service.list_players())

    @blueprint.get("/players/<int:player_id>/matchups")
    def player_matchups(player_id: int):
        try:
            payload = player_service.get_player_matchups(player_id, match_service.get_matches())
        except LookupError:
            abort(404, "Player not found")

        return jsonify(payload)

    @blueprint.get("/achievements")
    def list_achievements():
        return jsonify(achievements_service.list_achievements())

    @blueprint.post("/players")
    def create_player():
        payload = request.get_json(silent=True) or {}

        name = payload.get("name")
        if not isinstance(name, str) or not name.strip():
            abort(400, "Name must be provided")

        try:
            created = player_service.create_player(name)
            player_service.ensure_profiles(match_service.get_matches(), persist=True)
        except ValueError:
            abort(409, "A player with that name already exists")
        except RuntimeError as error:
            abort(500, str(error))

        return jsonify(created), 201

    @blueprint.put("/players/<int:player_id>")
    def update_player(player_id: int):
        payload = request.get_json(silent=True) or {}

        name = payload.get("name")
        if not isinstance(name, str) or not name.strip():
            abort(400, "Name must be provided")

        try:
            updated = player_service.update_player(player_id, name)
            player_service.ensure_profiles(match_service.get_matches(), persist=True)
        except LookupError:
            abort(404, "Player not found")
        except ValueError:
            abort(409, "A player with that name already exists")
        except RuntimeError as error:
            abort(500, str(error))

        return jsonify(updated)

    @blueprint.delete("/players/<int:player_id>")
    def delete_player(player_id: int):
        if any(player_id in match.get("players", []) for match in match_service.get_matches()):
            abort(409, "Cannot delete a player that has recorded matches")

        try:
            player_service.delete_player(player_id)
            player_service.ensure_profiles(match_service.get_matches(), persist=True)
        except LookupError:
            abort(404, "Player not found")
        except RuntimeError as error:
            abort(500, str(error))

        return "", 204

    return blueprint
