"""Stock levels, low-stock alerts and the stock movement log."""
from errors import ApiError, not_found
from utils import iso, now_sql


def stock_status(stock, threshold):
    if stock <= 0:
        return "Sold Out"
    return "Limited" if stock <= threshold else "Available"


def _get(conn, food_id):
    row = conn.execute("SELECT id, name, stock, low_stock_threshold FROM food_items WHERE id = ?", (food_id,)).fetchone()
    if not row:
        raise not_found("Menu item")
    return row


def adjust(conn, food_id, *, delta=None, set_to=None, reason="adjustment", note=""):
    """Change stock by `delta`, or set it to `set_to`. Never lets stock go below zero."""
    food = _get(conn, food_id)
    if (delta is None) == (set_to is None):
        raise ApiError("Provide either a change amount or a new stock value")
    change = int(delta) if delta is not None else int(set_to) - food["stock"]
    new_stock = food["stock"] + change
    if new_stock < 0:
        raise ApiError(f"Not enough stock of {food['name']} (only {food['stock']} left)", 409)
    if change == 0:
        return new_stock
    conn.execute(
        "UPDATE food_items SET stock = ?, status = ? WHERE id = ?",
        (new_stock, stock_status(new_stock, food["low_stock_threshold"]), food_id),
    )
    conn.execute(
        "INSERT INTO stock_movements (food_id, change, balance, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (food_id, change, new_stock, reason, note, now_sql()),
    )
    return new_stock


def set_threshold(conn, food_id, threshold):
    food = _get(conn, food_id)
    conn.execute(
        "UPDATE food_items SET low_stock_threshold = ?, status = ? WHERE id = ?",
        (threshold, stock_status(food["stock"], threshold), food_id),
    )


def list_inventory(conn):
    rows = conn.execute(
        "SELECT f.id, f.name, f.category, f.price, f.image_url, f.stock, f.low_stock_threshold, f.status, "
        "COALESCE(s.sold, 0) AS sold, "
        "(SELECT MAX(created_at) FROM stock_movements m WHERE m.food_id = f.id) AS last_movement "
        "FROM food_items f LEFT JOIN ("
        "  SELECT oi.food_id, SUM(oi.quantity) AS sold FROM order_items oi "
        "  JOIN orders o ON o.id = oi.order_id WHERE o.status != 'Cancelled' GROUP BY oi.food_id"
        ") s ON s.food_id = f.id ORDER BY (f.stock <= f.low_stock_threshold) DESC, f.stock ASC, f.name"
    ).fetchall()
    items = []
    for r in rows:
        items.append({
            "id": r["id"], "name": r["name"], "category": r["category"], "price": r["price"],
            "image_url": r["image_url"], "stock": r["stock"], "low_stock_threshold": r["low_stock_threshold"],
            "status": r["status"], "sold": r["sold"], "stock_value": round(r["stock"] * r["price"], 2),
            "last_movement": iso(r["last_movement"]),
        })
    summary = {
        "total_items": len(items),
        "units_in_stock": sum(i["stock"] for i in items),
        "stock_value": round(sum(i["stock_value"] for i in items), 2),
        "low_stock": sum(1 for i in items if i["status"] == "Limited"),
        "sold_out": sum(1 for i in items if i["status"] == "Sold Out"),
    }
    return {"items": items, "summary": summary}


def movements(conn, food_id, limit=40):
    _get(conn, food_id)
    rows = conn.execute(
        "SELECT change, balance, reason, note, created_at FROM stock_movements "
        "WHERE food_id = ? ORDER BY id DESC LIMIT ?", (food_id, limit),
    ).fetchall()
    return [{"change": r["change"], "balance": r["balance"], "reason": r["reason"], "note": r["note"],
             "created_at": iso(r["created_at"])} for r in rows]
