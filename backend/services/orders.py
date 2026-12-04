"""Cart pricing, placing orders, status workflow and order history.

All money is calculated here, on the server, from the menu prices in the
database. Prices sent by the browser are never trusted.
"""
import config
from errors import ApiError, not_found
from services import inventory
from utils import iso, like_pattern, money, now_sql
from validators import clean_int, clean_phone, clean_text

ACTIVE_STATUSES = ("Pending", "Preparing", "On the way")
ETA_MINUTES = {"Pending": 45, "Preparing": 30, "On the way": 12}
MAX_CART_LINES = 40


# ---------------------------------------------------------------- pricing ---
def _promo(code):
    code = (code or "").strip().upper()
    if not code:
        return None, None
    promo = config.PROMO_CODES.get(code)
    if not promo:
        raise ApiError("That promo code is not valid", field="promo")
    return code, promo


def price_cart(conn, raw_items, promo_code=None):
    """Validate a cart and return authoritative lines and totals. Raises ApiError on any problem."""
    if not isinstance(raw_items, list) or not raw_items:
        raise ApiError("Your cart is empty")
    if len(raw_items) > MAX_CART_LINES:
        raise ApiError("Too many different items in one order")

    lines, wanted = [], {}
    for raw in raw_items:
        if not isinstance(raw, dict):
            raise ApiError("Invalid cart item")
        food_id = clean_int(raw.get("food_id"), "Item", minimum=1)
        quantity = clean_int(raw.get("quantity"), "Quantity", minimum=1, maximum=config.MAX_QTY_PER_ITEM)
        food = conn.execute("SELECT * FROM food_items WHERE id = ?", (food_id,)).fetchone()
        if not food:
            raise ApiError("An item in your cart is no longer on the menu. Please remove it.", 409)

        catalogue = config.ADDONS.get(food["category"], [])
        chosen = {str(a) for a in (raw.get("addons") or [])}
        if chosen - {a["id"] for a in catalogue}:
            raise ApiError(f"Invalid add-on for {food['name']}")
        extras = [a for a in catalogue if a["id"] in chosen]  # keeps the menu's natural order
        addon_ids = [a["id"] for a in extras]
        unit_price = money(food["price"] + sum(a["price"] for a in extras))
        name = food["name"] + (f" (w/ {', '.join(a['label'] for a in extras)})" if extras else "")

        lines.append({"food_id": food_id, "name": name, "unit_price": unit_price, "quantity": quantity,
                      "addons": addon_ids, "image_url": food["image_url"] or "", "base_name": food["name"]})
        wanted[food_id] = wanted.get(food_id, 0) + quantity

    for food_id, quantity in wanted.items():
        food = conn.execute("SELECT name, stock FROM food_items WHERE id = ?", (food_id,)).fetchone()
        if food["stock"] <= 0:
            raise ApiError(f"Sorry, {food['name']} is sold out", 409)
        if quantity > food["stock"]:
            raise ApiError(f"Only {food['stock']} left of {food['name']}. Please reduce the quantity.", 409)

    code, promo = _promo(promo_code)
    subtotal = money(sum(l["unit_price"] * l["quantity"] for l in lines))
    discount = money(subtotal * promo["value"] / 100) if promo and promo["type"] == "percent" else 0.0
    free_delivery = (promo and promo["type"] == "free_delivery") or (subtotal - discount) >= config.FREE_DELIVERY_THRESHOLD
    delivery_fee = 0.0 if free_delivery else float(config.DELIVERY_FEE)
    return {
        "lines": lines, "subtotal": subtotal, "discount": discount, "delivery_fee": delivery_fee,
        "total": money(subtotal - discount + delivery_fee), "promo_code": code or "",
        "promo_label": promo["label"] if promo else "",
        "free_delivery_remaining": max(0.0, money(config.FREE_DELIVERY_THRESHOLD - (subtotal - discount))),
    }


# ----------------------------------------------------------- serialising ---
def _load(conn, order_rows, viewer_id=None, with_customer=False):
    if not order_rows:
        return []
    ids = [r["id"] for r in order_rows]
    marks = ",".join("?" * len(ids))
    items_by_order, history_by_order = {}, {}

    reviewed = set()
    if viewer_id:
        reviewed = {r["food_id"] for r in conn.execute("SELECT food_id FROM reviews WHERE user_id = ?", (viewer_id,))}
    for it in conn.execute(
        f"SELECT oi.*, f.image_url, f.name AS food_name FROM order_items oi "
        f"LEFT JOIN food_items f ON f.id = oi.food_id WHERE oi.order_id IN ({marks}) ORDER BY oi.id", ids):
        items_by_order.setdefault(it["order_id"], []).append({
            "food_id": it["food_id"], "name": it["product_name"], "price": it["price"], "quantity": it["quantity"],
            "image_url": it["image_url"] or "", "reviewed": it["food_id"] in reviewed,
        })
    for h in conn.execute(f"SELECT * FROM order_status_history WHERE order_id IN ({marks}) ORDER BY id", ids):
        history_by_order.setdefault(h["order_id"], []).append({"status": h["status"], "at": iso(h["created_at"])})

    result = []
    for r in order_rows:
        order = {
            "id": r["id"], "status": r["status"], "created_at": iso(r["order_date"]), "address": r["delivery_address"] or "",
            "phone": r["phone"] or "", "notes": r["notes"] or "", "subtotal": r["subtotal"] if r["subtotal"] is not None else r["total_amount"],
            "discount": r["discount"] or 0, "delivery_fee": r["delivery_fee"] or 0, "promo_code": r["promo_code"] or "",
            "total": r["total_amount"], "payment_method": r["payment_method"],
            "items": items_by_order.get(r["id"], []), "history": history_by_order.get(r["id"], []),
            "can_cancel": r["status"] == "Pending", "eta_minutes": ETA_MINUTES.get(r["status"]),
        }
        if with_customer:
            order["customer"] = {"id": r["user_id"], "name": f"{r['first_name']} {r['last_name']}".strip(), "email": r["email"]}
        result.append(order)
    return result


_ORDER_SELECT = ("SELECT o.*, u.first_name, u.last_name, u.email FROM orders o JOIN users u ON u.id = o.user_id")


def list_orders(conn, *, user_id=None, status=None, query=None, viewer_id=None, with_customer=False, limit=500):
    where, params = [], []
    if user_id:
        where.append("o.user_id = ?")
        params.append(user_id)
    if status:
        where.append("o.status = ?")
        params.append(status)
    if query:
        pattern = like_pattern(query.strip().lower().lstrip("#").replace("tb-", ""))
        where.append("(CAST(o.id AS TEXT) LIKE ? ESCAPE '\\' OR LOWER(u.first_name || ' ' || u.last_name) LIKE ? ESCAPE '\\' "
                     "OR LOWER(u.email) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(o.delivery_address, '')) LIKE ? ESCAPE '\\')")
        params += [pattern] * 4
    sql = _ORDER_SELECT + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY o.id DESC LIMIT ?"
    rows = conn.execute(sql, params + [limit]).fetchall()
    return _load(conn, rows, viewer_id=viewer_id, with_customer=with_customer)


def get_order(conn, order_id, *, user_id=None, viewer_id=None, with_customer=False):
    row = conn.execute(_ORDER_SELECT + " WHERE o.id = ?", (order_id,)).fetchone()
    if not row or (user_id and row["user_id"] != user_id):
        raise not_found("Order")
    return _load(conn, [row], viewer_id=viewer_id, with_customer=with_customer)[0]


# ---------------------------------------------------------------- actions ---
def place_order(conn, user, payload):
    """Create an order and reserve stock. The caller wraps this in a transaction."""
    address = clean_text(payload.get("address"), "Delivery address", required=True, max_len=250)
    if len(address) < 8:
        raise ApiError("Please enter a complete delivery address", field="address")
    phone = clean_phone(payload.get("phone"), required=True)
    notes = clean_text(payload.get("notes"), "Notes", max_len=200)
    priced = price_cart(conn, payload.get("items"), payload.get("promo_code"))

    now = now_sql()
    order_id = conn.execute(
        "INSERT INTO orders (user_id, total_amount, delivery_address, status, order_date, subtotal, discount, "
        "delivery_fee, promo_code, phone, notes) VALUES (?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?)",
        (user["id"], priced["total"], address, now, priced["subtotal"], priced["discount"], priced["delivery_fee"],
         priced["promo_code"], phone, notes),
    ).lastrowid
    for line in priced["lines"]:
        conn.execute("INSERT INTO order_items (order_id, product_name, price, quantity, food_id) VALUES (?, ?, ?, ?, ?)",
                     (order_id, line["name"], line["unit_price"], line["quantity"], line["food_id"]))
        inventory.adjust(conn, line["food_id"], delta=-line["quantity"], reason="order", note=f"Order #{order_id}")
    conn.execute("INSERT INTO order_status_history (order_id, status, created_at) VALUES (?, 'Pending', ?)", (order_id, now))
    # remember the contact details for next time
    conn.execute("UPDATE users SET address = ?, phone = ? WHERE id = ?", (address, phone, user["id"]))
    return get_order(conn, order_id, viewer_id=user["id"])


def _restock(conn, order_id, note):
    for it in conn.execute("SELECT food_id, quantity FROM order_items WHERE order_id = ? AND food_id IS NOT NULL", (order_id,)):
        if conn.execute("SELECT 1 FROM food_items WHERE id = ?", (it["food_id"],)).fetchone():
            inventory.adjust(conn, it["food_id"], delta=it["quantity"], reason="cancel", note=note)


def change_status(conn, order_id, new_status):
    """Move an order along the workflow. Cancelling puts the stock back."""
    if new_status not in config.ORDER_STATUSES:
        raise ApiError("Unknown order status")
    row = conn.execute("SELECT id, status FROM orders WHERE id = ?", (order_id,)).fetchone()
    if not row:
        raise not_found("Order")
    if new_status == row["status"]:
        return
    if new_status not in config.ORDER_TRANSITIONS[row["status"]]:
        raise ApiError(f"An order that is '{row['status']}' cannot be changed to '{new_status}'", 409)
    if new_status == "Cancelled":
        _restock(conn, order_id, f"Order #{order_id} cancelled")
    conn.execute("UPDATE orders SET status = ? WHERE id = ?", (new_status, order_id))
    conn.execute("INSERT INTO order_status_history (order_id, status, created_at) VALUES (?, ?, ?)", (order_id, new_status, now_sql()))


def cancel_own_order(conn, user_id, order_id):
    order = get_order(conn, order_id, user_id=user_id)
    if order["status"] != "Pending":
        raise ApiError("Only orders that have not been accepted yet can be cancelled", 409)
    change_status(conn, order_id, "Cancelled")


def delete_order(conn, order_id):
    row = conn.execute("SELECT status FROM orders WHERE id = ?", (order_id,)).fetchone()
    if not row:
        raise not_found("Order")
    if row["status"] in ACTIVE_STATUSES:
        _restock(conn, order_id, f"Order #{order_id} deleted")
    conn.execute("DELETE FROM order_status_history WHERE order_id = ?", (order_id,))
    conn.execute("DELETE FROM order_items WHERE order_id = ?", (order_id,))
    conn.execute("DELETE FROM orders WHERE id = ?", (order_id,))
