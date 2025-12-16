from flask import Blueprint

from server import state

blueprint = Blueprint("matches", __name__)


@blueprint.get("/matches")
def list_matches():
    return state.list_matches()


@blueprint.get("/matchup")
def matchup_preview():
    return state.matchup_preview()


@blueprint.post("/matches")
def record_match():
    return state.record_match()


@blueprint.put("/matches/<int:match_id>")
def update_match(match_id: int):
    return state.update_match(match_id)


@blueprint.delete("/matches/<int:match_id>")
def delete_match(match_id: int):
    return state.delete_match(match_id)
