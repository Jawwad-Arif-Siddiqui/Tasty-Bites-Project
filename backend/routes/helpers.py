"""Shared route helpers: DB access, JSON responses, authentication decorators and rate limiting."""
import time
from collections import defaultdict, deque
from functools import wraps

from flask import current_app, g, jsonify, request

import database
import security
from errors import ApiError


def get_db():
    """One SQLite connection per request, closed automatically at the end."""
    if "db" not in g:
        g.db = database.connect(current_app.config["DB_PATH"])
    return g.db


def ok(**data):
    return jsonify({"success": True, **data})


def json_body():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Request body must be a JSON object")
    return data


def _token_user(conn):
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    payload = security.decode_token(header[7:], current_app.config["SECRET_KEY"])
    if not payload:
        return None
    return conn.execute("SELECT * FROM users WHERE id = ?", (payload["uid"],)).fetchone()


def optional_user():
    """The logged-in user, or None for guests."""
    return _token_user(get_db())


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        user = _token_user(get_db())
        if not user:
            raise ApiError("Please log in to continue", 401)
        g.user = user
        return view(*args, **kwargs)
    return wrapper


def admin_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        user = _token_user(get_db())
        if not user:
            raise ApiError("Please log in to continue", 401)
        if user["role"] != "admin":
            raise ApiError("Administrator access required", 403)
        g.user = user
        return view(*args, **kwargs)
    return wrapper


class RateLimiter:
    """Allow `limit` calls per `window` seconds per key (kept in memory, fine for a single process)."""

    def __init__(self, limit, window):
        self.limit, self.window = limit, window
        self._hits = defaultdict(deque)

    def check(self, key):
        now = time.time()
        hits = self._hits[key]
        while hits and hits[0] <= now - self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            raise ApiError("Too many attempts. Please wait a minute and try again.", 429)
        hits.append(now)

    def reset(self):
        self._hits.clear()


login_limiter = RateLimiter(limit=10, window=60)
