"""Customer order endpoints: place, list, track and cancel."""
from flask import Blueprint, g

from database import transaction
from routes.helpers import get_db, json_body, login_required, ok
from services import orders

bp = Blueprint("orders", __name__, url_prefix="/api/orders")


@bp.post("")
@login_required
def place_order():
    with transaction(get_db()) as conn:
        order = orders.place_order(conn, g.user, json_body())
    return ok(order=order), 201


@bp.get("")
@login_required
def my_orders():
    return ok(orders=orders.list_orders(get_db(), user_id=g.user["id"], viewer_id=g.user["id"]))


@bp.get("/<int:order_id>")
@login_required
def get_order(order_id):
    return ok(order=orders.get_order(get_db(), order_id, user_id=g.user["id"], viewer_id=g.user["id"]))


@bp.post("/<int:order_id>/cancel")
@login_required
def cancel_order(order_id):
    with transaction(get_db()) as conn:
        orders.cancel_own_order(conn, g.user["id"], order_id)
    return ok(order=orders.get_order(get_db(), order_id, user_id=g.user["id"], viewer_id=g.user["id"]))
