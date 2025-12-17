from __future__ import annotations

from typing import Any, Optional

from flask import jsonify, request

from server import auth, config

_PROTECTED_METHODS = set(config.PROTECTED_METHODS)


def _extract_auth_token() -> Optional[str]:
    header_token = request.headers.get(auth.get_auth_header_name())
    if header_token:
        return header_token.strip()

    authorization_header = request.headers.get("Authorization")
    if not authorization_header:
        return None

    scheme, _, value = authorization_header.partition(" ")
    if scheme.lower() != "bearer" or not value:
        return None

    return value.strip()


def shared_secret_guard() -> Optional[Any]:
    if not auth.auth_enabled():
        return None

    if request.method == "OPTIONS":
        return None

    endpoint = request.endpoint or ""
    if endpoint in {"auth_login", "auth.login"}:
        return None

    if request.method not in _PROTECTED_METHODS:
        return None

    token = _extract_auth_token()
    if not token or not auth.is_token_valid(token):
        return jsonify({"error": "Unauthorized"}), 401

    return None
