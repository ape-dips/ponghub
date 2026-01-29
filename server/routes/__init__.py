from __future__ import annotations

from typing import TYPE_CHECKING

from flask import Flask

from . import auth, matches, players, seasons

if TYPE_CHECKING:
    from server.controllers.matches import MatchController
    from server.services.achievements import AchievementsService
    from server.services.matches import MatchService
    from server.services.players import PlayerService
    from server.services.seasons import SeasonsService


def register_blueprints(
    app: Flask,
    *,
    player_service: "PlayerService",
    match_service: "MatchService",
    achievements_service: "AchievementsService",
    match_controller: "MatchController",
    seasons_service: "SeasonsService",
) -> None:
    """Attach all API blueprints to the Flask application."""
    app.register_blueprint(auth.blueprint)
    app.register_blueprint(
        players.create_blueprint(
            player_service=player_service,
            match_service=match_service,
            achievements_service=achievements_service,
        )
    )
    app.register_blueprint(matches.create_blueprint(match_service, match_controller))
    app.register_blueprint(seasons.create_blueprint(seasons_service))
