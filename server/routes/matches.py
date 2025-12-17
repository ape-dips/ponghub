from __future__ import annotations

from typing import TYPE_CHECKING, Any, Callable

from flask import Blueprint, abort, jsonify, request

if TYPE_CHECKING:
    from server.controllers.matches import MatchController
    from server.services.matches import MatchService


def create_blueprint(match_service: "MatchService", match_controller: "MatchController") -> Blueprint:
    blueprint = Blueprint("matches", __name__)

    def _handle_match_operation(operation: Callable[[], Any], *, success_status: int):
        try:
            result = operation()
        except LookupError as error:
            abort(404, str(error))
        except ValueError as error:
            abort(400, str(error))
        except RuntimeError as error:
            abort(500, str(error))

        if success_status == 204:
            return "", 204

        return jsonify(result), success_status

    @blueprint.get("/matches")
    def list_matches():
        return jsonify(match_service.list_matches())

    @blueprint.get("/matchup")
    def matchup_preview():
        player_one_id = request.args.get("player_one", type=int)
        player_two_id = request.args.get("player_two", type=int)

        if player_one_id is None or player_two_id is None:
            abort(400, "Both player_one and player_two query params are required")

        try:
            payload = match_controller.matchup_preview(player_one_id, player_two_id)
        except ValueError as error:
            abort(400, str(error))
        except LookupError:
            abort(404, "One or both players were not found")

        return jsonify(payload)

    @blueprint.post("/matches")
    def record_match():
        payload = request.get_json(silent=True) or {}
        return _handle_match_operation(lambda: match_controller.record_match(payload), success_status=201)

    @blueprint.put("/matches/<int:match_id>")
    def update_match(match_id: int):
        payload = request.get_json(silent=True) or {}
        return _handle_match_operation(
            lambda: match_controller.update_match(match_id, payload),
            success_status=200,
        )

    @blueprint.delete("/matches/<int:match_id>")
    def delete_match(match_id: int):
        return _handle_match_operation(lambda: match_controller.delete_match(match_id), success_status=204)

    return blueprint
