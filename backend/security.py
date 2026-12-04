"""Password hashing and signed access tokens, using only the standard library."""
import base64
import hashlib
import hmac
import json
import secrets
import time

import config

_ALGORITHM = "pbkdf2_sha256"


def hash_password(password, iterations=None):
    iterations = iterations or config.PASSWORD_HASH_ITERATIONS
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), iterations).hex()
    return f"{_ALGORITHM}${iterations}${salt}${digest}"


def is_hashed(stored):
    return isinstance(stored, str) and stored.startswith(_ALGORITHM + "$")


def verify_password(password, stored):
    """Check a password. Old plain-text rows (from earlier versions) are still accepted."""
    if not is_hashed(stored):
        return hmac.compare_digest(str(stored or ""), password)
    try:
        _, iterations, salt, digest = stored.split("$")
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), int(iterations)).hex()
    except ValueError:
        return False
    return hmac.compare_digest(candidate, digest)


def _b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text):
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _sign(body, secret):
    return _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())


def create_token(user_id, role, secret=None, ttl=None):
    payload = {"uid": user_id, "role": role, "exp": int(time.time()) + (ttl or config.TOKEN_TTL_SECONDS)}
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    return f"{body}.{_sign(body, secret or config.SECRET_KEY)}"


def decode_token(token, secret=None):
    """Return the token payload, or None when it is malformed, tampered with or expired."""
    try:
        body, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(body, secret or config.SECRET_KEY)):
            return None
        payload = json.loads(_unb64(body))
    except (ValueError, AttributeError, json.JSONDecodeError):
        return None
    return payload if payload.get("exp", 0) >= time.time() else None
