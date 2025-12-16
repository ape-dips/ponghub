from flask import Blueprint

from server import state

blueprint = Blueprint("auth", __name__)


@blueprint.post("/auth/login")
def login():
    return state.auth_login()
