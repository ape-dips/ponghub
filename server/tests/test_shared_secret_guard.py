from __future__ import annotations

from flask import Flask

import server.auth as auth
from server.middleware.shared_secret import shared_secret_guard


def test_guard_blocks_protected_request_without_token(monkeypatch) -> None:
    monkeypatch.setattr(auth, "auth_enabled", lambda: True)
    monkeypatch.setattr(auth, "get_auth_header_name", lambda: "X-Test-Token")
    monkeypatch.setattr(auth, "is_token_valid", lambda _: False)

    app = Flask(__name__)
    with app.test_request_context("/players", method="POST"):
        response, status = shared_secret_guard()

    assert status == 401
    assert response.json == {"error": "Unauthorized"}


def test_guard_allows_valid_token(monkeypatch) -> None:
    monkeypatch.setattr(auth, "auth_enabled", lambda: True)
    monkeypatch.setattr(auth, "get_auth_header_name", lambda: "X-Test-Token")
    monkeypatch.setattr(auth, "is_token_valid", lambda token: token == "good")

    app = Flask(__name__)
    with app.test_request_context("/players", method="POST", headers={"X-Test-Token": "good"}):
        result = shared_secret_guard()

    assert result is None


def test_guard_skips_non_protected_methods(monkeypatch) -> None:
    monkeypatch.setattr(auth, "auth_enabled", lambda: True)
    monkeypatch.setattr(auth, "get_auth_header_name", lambda: "X-Test-Token")
    monkeypatch.setattr(auth, "is_token_valid", lambda _: False)

    app = Flask(__name__)
    with app.test_request_context("/players", method="GET"):
        result = shared_secret_guard()

    assert result is None
