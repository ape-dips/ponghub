from __future__ import annotations

import hmac
from typing import Any

from flask import jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer

from server import config

_AUTH_SHARED_SECRET = config.SHARED_SECRET
_AUTH_HEADER_NAME = config.AUTH_HEADER_NAME
_AUTH_TOKEN_TTL_SECONDS = config.AUTH_TOKEN_TTL_SECONDS
_serializer = URLSafeTimedSerializer(config.SECRET_KEY, salt="ponghub-auth")


def auth_enabled() -> bool:
    return bool(_AUTH_SHARED_SECRET)


def generate_auth_token() -> str:
    return _serializer.dumps({"type": "session"})


def is_token_valid(token: str) -> bool:
    try:
        data = _serializer.loads(token, max_age=_AUTH_TOKEN_TTL_SECONDS)
    except (BadSignature, SignatureExpired):
        return False
    return isinstance(data, dict) and data.get("type") == "session"


def _shared_secret_matches(candidate: str) -> bool:
    if not _AUTH_SHARED_SECRET:
        return False
    return hmac.compare_digest(candidate, _AUTH_SHARED_SECRET)


def login() -> Any:
    if not auth_enabled():
        return jsonify({"error": "Shared secret authentication is not configured"}), 503

    payload = request.get_json(silent=True) or {}
    raw_code = payload.get("code")
    if not isinstance(raw_code, str) or not raw_code.strip():
        return jsonify({"error": "Missing code"}), 400

    candidate = raw_code.strip()
    if not _shared_secret_matches(candidate):
        return jsonify({"error": "Invalid code"}), 401

    token = generate_auth_token()
    return jsonify({"token": token})


def get_auth_header_name() -> str:
    return _AUTH_HEADER_NAME
