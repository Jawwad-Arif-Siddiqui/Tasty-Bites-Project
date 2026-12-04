"""Registration, login and profile endpoints."""
from flask import Blueprint, current_app, g, request

import security
from database import transaction
from routes.helpers import get_db, json_body, login_limiter, login_required, ok
from services import users

bp = Blueprint("auth", __name__, url_prefix="/api")


def _session(row):
    return {"token": security.create_token(row["id"], row["role"], current_app.config["SECRET_KEY"]), "user": users.public_user(row)}


@bp.post("/register")
def register():
    with transaction(get_db()) as conn:
        row = users.register(conn, json_body())
    return ok(**_session(row)), 201


@bp.post("/login")
def login():
    data = json_body()
    login_limiter.check(f"{request.remote_addr}:{(data.get('email') or '').lower()}")
    conn = get_db()
    row = users.authenticate(conn, data.get("email"), data.get("password"))
    return ok(**_session(row))


@bp.get("/me")
@login_required
def me():
    conn = get_db()
    return ok(user=users.public_user(g.user), stats=users.profile_stats(conn, g.user["id"]))


@bp.put("/me")
@login_required
def update_me():
    with transaction(get_db()) as conn:
        row = users.update_profile(conn, g.user["id"], json_body())
    return ok(user=users.public_user(row))


@bp.post("/me/password")
@login_required
def change_password():
    data = json_body()
    with transaction(get_db()) as conn:
        users.change_password(conn, g.user["id"], data.get("current_password"), data.get("new_password"))
    return ok(message="Password updated")
