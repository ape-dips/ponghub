from flask import Blueprint

from server import state

blueprint = Blueprint("players", __name__)


@blueprint.get("/players")
def list_players():
    return state.list_players()


@blueprint.get("/achievements")
def list_achievements():
    return state.list_achievements()


@blueprint.post("/players")
def create_player():
    return state.create_player()


@blueprint.put("/players/<int:player_id>")
def update_player(player_id: int):
    return state.update_player(player_id)


@blueprint.delete("/players/<int:player_id>")
def delete_player(player_id: int):
    return state.delete_player(player_id)
