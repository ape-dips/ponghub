from flask import Flask

from . import auth, matches, players


def register_blueprints(app: Flask) -> None:
    """Attach all API blueprints to the Flask application."""
    app.register_blueprint(auth.blueprint)
    app.register_blueprint(players.blueprint)
    app.register_blueprint(matches.blueprint)
