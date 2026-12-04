"""Restaurant admin endpoints. Every route requires an administrator token."""
import csv
import io

from flask import Blueprint, Response, request

from database import transaction
from errors import ApiError
from routes.helpers import admin_required, get_db, json_body, ok
from services import catalog, inventory, orders, reports, reviews, users
from validators import clean_int

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@bp.before_request
@admin_required
def _require_admin():
    """Runs before every admin route (the decorator raises 401/403 when needed)."""
    return None


def _days():
    return clean_int(request.args.get("days", 30), "Days", minimum=1, maximum=365)


# ---- dashboard ---------------------------------------------------------------
@bp.get("/overview")
def overview():
    return ok(**reports.dashboard(get_db()))


# ---- orders ------------------------------------------------------------------
@bp.get("/orders")
def list_orders():
    return ok(orders=orders.list_orders(get_db(), status=request.args.get("status") or None,
                                        query=request.args.get("q") or None, with_customer=True))


@bp.patch("/orders/<int:order_id>/status")
def set_order_status(order_id):
    with transaction(get_db()) as conn:
        orders.change_status(conn, order_id, json_body().get("status"))
    return ok(order=orders.get_order(get_db(), order_id, with_customer=True))


@bp.delete("/orders/<int:order_id>")
def delete_order(order_id):
    with transaction(get_db()) as conn:
        orders.delete_order(conn, order_id)
    return ok()


# ---- menu --------------------------------------------------------------------
@bp.get("/foods")
def list_foods():
    return ok(foods=catalog.list_foods(get_db(), admin=True, sort="newest"))


@bp.post("/foods")
def create_food():
    with transaction(get_db()) as conn:
        food = catalog.create_food(conn, json_body())
    return ok(food=food), 201


@bp.put("/foods/<int:food_id>")
def update_food(food_id):
    with transaction(get_db()) as conn:
        food = catalog.update_food(conn, food_id, json_body())
    return ok(food=food)


@bp.delete("/foods/<int:food_id>")
def delete_food(food_id):
    with transaction(get_db()) as conn:
        catalog.delete_food(conn, food_id)
    return ok()


# ---- inventory ---------------------------------------------------------------
@bp.get("/inventory")
def get_inventory():
    return ok(**inventory.list_inventory(get_db()))


@bp.post("/inventory/<int:food_id>/adjust")
def adjust_inventory(food_id):
    data = json_body()
    note = (data.get("note") or "").strip()[:100]
    with transaction(get_db()) as conn:
        if "threshold" in data:
            inventory.set_threshold(conn, food_id, clean_int(data["threshold"], "Low stock alert", minimum=0, maximum=10_000))
        if data.get("delta") not in (None, ""):
            inventory.adjust(conn, food_id, delta=clean_int(data["delta"], "Change", minimum=-100_000, maximum=100_000),
                             reason="restock" if int(data["delta"]) > 0 else "adjustment", note=note)
        elif data.get("set_to") not in (None, ""):
            inventory.adjust(conn, food_id, set_to=clean_int(data["set_to"], "Stock", minimum=0, maximum=100_000),
                             reason="adjustment", note=note)
        elif "threshold" not in data:
            raise ApiError("Nothing to change")
    return ok(**inventory.list_inventory(get_db()))


@bp.get("/inventory/<int:food_id>/movements")
def stock_movements(food_id):
    return ok(movements=inventory.movements(get_db(), food_id))


# ---- reports -----------------------------------------------------------------
@bp.get("/reports")
def sales_report():
    return ok(report=reports.sales_report(get_db(), _days()))


@bp.get("/reports/export")
def export_report():
    buffer = io.StringIO()
    csv.writer(buffer).writerows(reports.export_rows(get_db(), _days()))
    return Response(buffer.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=tasty-bites-sales.csv"})


# ---- reviews & customers -----------------------------------------------------
@bp.get("/reviews")
def list_reviews():
    return ok(reviews=reviews.list_all(get_db()))


@bp.post("/reviews/<int:review_id>/reply")
def reply_review(review_id):
    with transaction(get_db()) as conn:
        reviews.reply(conn, review_id, json_body().get("reply"))
    return ok()


@bp.delete("/reviews/<int:review_id>")
def delete_review(review_id):
    with transaction(get_db()) as conn:
        reviews.delete(conn, review_id)
    return ok()


@bp.get("/customers")
def customers():
    return ok(customers=users.list_customers(get_db()))
