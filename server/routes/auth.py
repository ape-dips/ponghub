from flask import Blueprint

from server import auth

blueprint = Blueprint("auth", __name__)


@blueprint.post("/auth/login")
def login():
    return auth.login()
