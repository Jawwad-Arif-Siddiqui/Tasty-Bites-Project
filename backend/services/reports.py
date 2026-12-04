"""Sales analytics for the admin dashboard and the CSV export."""
from collections import defaultdict
from datetime import timedelta

from services import inventory
from utils import iso, parse_sql, to_local, utcnow

REPORT_STATUSES = ("Pending", "Preparing", "On the way", "Delivered", "Cancelled")


def _pct_change(current, previous):
    if not previous:
        return None
    return round((current - previous) / previous * 100, 1)


def _orders_with_items(conn, since_sql):
    orders = conn.execute(
        "SELECT o.*, u.created_at AS user_joined FROM orders o JOIN users u ON u.id = o.user_id WHERE o.order_date >= ? ORDER BY o.id",
        (since_sql,)).fetchall()
    items = defaultdict(list)
    if orders:
        for it in conn.execute(
            "SELECT oi.order_id, oi.food_id, oi.product_name, oi.price, oi.quantity, COALESCE(f.category, 'Other') AS category, "
            "COALESCE(f.name, oi.product_name) AS base_name FROM order_items oi LEFT JOIN food_items f ON f.id = oi.food_id "
            "WHERE oi.order_id IN (SELECT id FROM orders WHERE order_date >= ?)", (since_sql,)):
            items[it["order_id"]].append(it)
    return orders, items


def sales_report(conn, days=30, now=None):
    now = now or utcnow()
    today = to_local(now).date()
    start = today - timedelta(days=days - 1)
    prev_start = start - timedelta(days=days)
    # order_date is stored in UTC, so widen the SQL window a little and filter by local date in Python
    orders, items = _orders_with_items(conn, (prev_start - timedelta(days=1)).isoformat() + " 00:00:00")

    current, previous = [], []
    for o in orders:
        local_day = to_local(parse_sql(o["order_date"])).date()
        if start <= local_day <= today:
            current.append((o, local_day))
        elif prev_start <= local_day < start:
            previous.append((o, local_day))

    def valid(rows):
        return [(o, d) for o, d in rows if o["status"] != "Cancelled"]

    cur_valid, prev_valid = valid(current), valid(previous)
    revenue = round(sum(o["total_amount"] for o, _ in cur_valid), 2)
    prev_revenue = round(sum(o["total_amount"] for o, _ in prev_valid), 2)

    daily_map = {start + timedelta(days=i): {"revenue": 0.0, "orders": 0} for i in range(days)}
    by_hour = [0] * 24
    for o, day in cur_valid:
        daily_map[day]["revenue"] += o["total_amount"]
        daily_map[day]["orders"] += 1
        by_hour[to_local(parse_sql(o["order_date"])).hour] += 1

    categories, dishes = defaultdict(lambda: {"revenue": 0.0, "quantity": 0}), {}
    items_sold = 0
    for o, _ in cur_valid:
        for it in items[o["id"]]:
            line = it["price"] * it["quantity"]
            categories[it["category"]]["revenue"] += line
            categories[it["category"]]["quantity"] += it["quantity"]
            entry = dishes.setdefault(it["base_name"], {"food_id": it["food_id"], "name": it["base_name"], "quantity": 0, "revenue": 0.0})
            entry["quantity"] += it["quantity"]
            entry["revenue"] += line
            items_sold += it["quantity"]
    category_total = sum(c["revenue"] for c in categories.values()) or 1

    promos = defaultdict(lambda: {"uses": 0, "discount": 0.0})
    for o, _ in cur_valid:
        if o["promo_code"]:
            promos[o["promo_code"]]["uses"] += 1
            promos[o["promo_code"]]["discount"] += o["discount"] or 0

    customers = defaultdict(int)
    for o, _ in cur_valid:
        customers[o["user_id"]] += 1
    joined = {o["user_id"]: o["user_joined"] for o, _ in cur_valid}
    new_customers = sum(1 for uid, j in joined.items() if (j or "")[:10] >= start.isoformat())
    repeat = sum(1 for n in customers.values() if n > 1)

    cancelled = sum(1 for o, _ in current if o["status"] == "Cancelled")
    status_counts = {s: sum(1 for o, _ in current if o["status"] == s) for s in REPORT_STATUSES}

    return {
        "days": days, "start": start.isoformat(), "end": today.isoformat(),
        "totals": {
            "revenue": revenue, "orders": len(cur_valid), "items_sold": items_sold,
            "aov": round(revenue / len(cur_valid), 2) if cur_valid else 0,
            "discounts": round(sum(o["discount"] or 0 for o, _ in cur_valid), 2),
            "delivery_fees": round(sum(o["delivery_fee"] or 0 for o, _ in cur_valid), 2),
            "cancelled": cancelled, "cancel_rate": round(cancelled / len(current) * 100, 1) if current else 0,
            "customers": len(customers), "new_customers": new_customers, "repeat_customers": repeat,
            "revenue_change": _pct_change(revenue, prev_revenue), "orders_change": _pct_change(len(cur_valid), len(prev_valid)),
        },
        "daily": [{"date": d.isoformat(), "revenue": round(v["revenue"], 2), "orders": v["orders"]} for d, v in sorted(daily_map.items())],
        "by_category": sorted(
            ({"category": c, "revenue": round(v["revenue"], 2), "quantity": v["quantity"], "share": round(v["revenue"] / category_total * 100, 1)}
             for c, v in categories.items()), key=lambda x: -x["revenue"]),
        "top_items": sorted(({**d, "revenue": round(d["revenue"], 2)} for d in dishes.values()), key=lambda x: (-x["quantity"], -x["revenue"]))[:8],
        "by_hour": [{"hour": h, "orders": n} for h, n in enumerate(by_hour)],
        "status": status_counts,
        "promos": [{"code": c, "uses": v["uses"], "discount": round(v["discount"], 2)} for c, v in sorted(promos.items())],
    }


def dashboard(conn, now=None):
    """Everything the admin overview page needs in one call."""
    from services import orders as order_service  # local import avoids a circular dependency

    report = sales_report(conn, 7, now)
    inv = inventory.list_inventory(conn)
    counts = {r["status"]: r["n"] for r in conn.execute("SELECT status, COUNT(*) AS n FROM orders GROUP BY status")}
    today = report["daily"][-1]
    return {
        "report": report,
        "counts": counts,
        "today": today,
        "inventory": inv["summary"],
        "low_stock": [i for i in inv["items"] if i["status"] != "Available"][:6],
        "recent_orders": order_service.list_orders(conn, with_customer=True, limit=6),
        "reviews": conn.execute("SELECT COUNT(*) AS n, COALESCE(AVG(rating), 0) AS avg FROM reviews").fetchone()["n"],
    }


def export_rows(conn, days=30, now=None):
    """Rows for the CSV export: one line per ordered item."""
    now = now or utcnow()
    start = to_local(now).date() - timedelta(days=days - 1)
    rows = [["Order", "Date (UTC)", "Customer", "Status", "Item", "Qty", "Unit price", "Line total", "Promo", "Order total"]]
    query = (
        "SELECT o.id, o.order_date, o.status, o.promo_code, o.total_amount, u.first_name, u.last_name, "
        "oi.product_name, oi.quantity, oi.price FROM orders o JOIN users u ON u.id = o.user_id "
        "JOIN order_items oi ON oi.order_id = o.id WHERE o.order_date >= ? ORDER BY o.id, oi.id")
    for r in conn.execute(query, ((start - timedelta(days=1)).isoformat() + " 00:00:00",)):
        if to_local(parse_sql(r["order_date"])).date() >= start:
            rows.append([f"TB-{r['id']}", iso(r["order_date"]), f"{r['first_name']} {r['last_name']}".strip(), r["status"],
                         r["product_name"], r["quantity"], r["price"], round(r["price"] * r["quantity"], 2),
                         r["promo_code"] or "", r["total_amount"]])
    return rows
