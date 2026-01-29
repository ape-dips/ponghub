from __future__ import annotations

from typing import TYPE_CHECKING

from flask import Blueprint, jsonify

if TYPE_CHECKING:
    from server.services.seasons import SeasonsService


def create_blueprint(seasons_service: "SeasonsService") -> Blueprint:
    blueprint = Blueprint("seasons", __name__)

    @blueprint.get("/seasons")
    def list_seasons():
        return jsonify(seasons_service.list_seasons())

    @blueprint.get("/seasons/current")
    def current_season():
        return jsonify(seasons_service.get_active_season())

    return blueprint
