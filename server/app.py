from __future__ import annotations

import os

from flask import Flask
from flask_cors import CORS

from server import config
from server.routes import register_blueprints
from server.middleware.shared_secret import shared_secret_guard


def create_app() -> Flask:
    app = Flask(__name__)
    app.config["SECRET_KEY"] = config.SECRET_KEY
    CORS(app, resources={r"/*": {"origins": ["http://localhost:3000", "http://127.0.0.1:3000"]}})

    register_blueprints(app)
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
