from __future__ import annotations

import os

from flask import Flask
from flask_cors import CORS

from server import config
from server.controllers.matches import MatchController
from server.middleware.shared_secret import shared_secret_guard
from server.routes import register_blueprints
from server.services.achievements import AchievementsService
from server.services.matches import MatchService
from server.services.players import PlayerService
from server.services.seasons import SeasonsService
from server.storage import storage


def create_app() -> Flask:
    app = Flask(__name__)
    app.config["SECRET_KEY"] = config.SECRET_KEY
    CORS(app, resources={r"/*": {"origins": ["http://localhost:3000", "http://127.0.0.1:3000"]}})

    achievements_service = AchievementsService(storage)
    seasons_service = SeasonsService(storage)
    player_service = PlayerService(storage, achievements_service, seasons_service)
    match_service = MatchService(storage, player_service)
    match_controller = MatchController(match_service, player_service)

    player_service.ensure_profiles(match_service.get_matches(), persist=True)

    register_blueprints(
        app,
        player_service=player_service,
        match_service=match_service,
        achievements_service=achievements_service,
        match_controller=match_controller,
        seasons_service=seasons_service,
    )
    app.before_request(shared_secret_guard)

    return app


def run() -> None:
    app = create_app()
    app.run(
        host=os.getenv("FLASK_RUN_HOST", "0.0.0.0"),
        port=int(os.getenv("FLASK_RUN_PORT", "5000")),
        debug=config.is_debug_enabled(),
    )


if __name__ == "__main__":
    run()
