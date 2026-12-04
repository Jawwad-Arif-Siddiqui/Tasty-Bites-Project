"""Customer reviews. Only people who received a dish can rate it (verified purchase)."""
from errors import ApiError, not_found
from utils import iso, now_sql
from validators import clean_int, clean_text


def _author(first, last):
    first, last = (first or "").strip(), (last or "").strip()
    return f"{first} {last[:1]}." if last else first or "Customer"


def has_received(conn, user_id, food_id):
    return bool(conn.execute(
        "SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id "
        "WHERE o.user_id = ? AND oi.food_id = ? AND o.status = 'Delivered' LIMIT 1", (user_id, food_id)).fetchone())


def _food_exists(conn, food_id):
    if not conn.execute("SELECT 1 FROM food_items WHERE id = ?", (food_id,)).fetchone():
        raise not_found("Menu item")


def _serialize(row, viewer_id=None):
    return {"id": row["id"], "food_id": row["food_id"], "rating": row["rating"], "comment": row["comment"] or "",
            "author": _author(row["first_name"], row["last_name"]), "created_at": iso(row["created_at"]),
            "admin_reply": row["admin_reply"] or "", "verified": True, "mine": viewer_id == row["user_id"]}


def list_for_food(conn, food_id, viewer_id=None):
    _food_exists(conn, food_id)
    rows = conn.execute(
        "SELECT r.*, u.first_name, u.last_name FROM reviews r JOIN users u ON u.id = r.user_id "
        "WHERE r.food_id = ? ORDER BY r.id DESC", (food_id,)).fetchall()
    distribution = {str(n): 0 for n in range(1, 6)}
    for r in rows:
        distribution[str(r["rating"])] += 1
    count = len(rows)
    result = {
        "average": round(sum(r["rating"] for r in rows) / count, 1) if count else None,
        "count": count, "distribution": distribution,
        "reviews": [_serialize(r, viewer_id) for r in rows],
        "can_review": False, "my_review": None, "reason": "",
    }
    if viewer_id:
        mine = next((r for r in result["reviews"] if r["mine"]), None)
        result["my_review"] = mine
        result["can_review"] = has_received(conn, viewer_id, food_id)
        if not result["can_review"]:
            result["reason"] = "You can review this dish after it has been delivered to you."
    else:
        result["reason"] = "Log in and order this dish to leave a review."
    return result


def save(conn, user_id, food_id, rating, comment):
    """Create or update the user's review for a dish."""
    _food_exists(conn, food_id)
    rating = clean_int(rating, "Rating", minimum=1, maximum=5)
    comment = clean_text(comment, "Comment", max_len=500)
    if not has_received(conn, user_id, food_id):
        raise ApiError("You can review a dish once it has been delivered to you", 403)
    existing = conn.execute("SELECT id FROM reviews WHERE food_id = ? AND user_id = ?", (food_id, user_id)).fetchone()
    if existing:
        conn.execute("UPDATE reviews SET rating = ?, comment = ? WHERE id = ?", (rating, comment, existing["id"]))
    else:
        conn.execute("INSERT INTO reviews (food_id, user_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?)",
                     (food_id, user_id, rating, comment, now_sql()))


def delete(conn, review_id):
    if not conn.execute("SELECT 1 FROM reviews WHERE id = ?", (review_id,)).fetchone():
        raise not_found("Review")
    conn.execute("DELETE FROM reviews WHERE id = ?", (review_id,))


def reply(conn, review_id, text):
    if not conn.execute("SELECT 1 FROM reviews WHERE id = ?", (review_id,)).fetchone():
        raise not_found("Review")
    conn.execute("UPDATE reviews SET admin_reply = ? WHERE id = ?", (clean_text(text, "Reply", max_len=300), review_id))


def list_all(conn):
    rows = conn.execute(
        "SELECT r.*, u.first_name, u.last_name, u.email, f.name AS food_name FROM reviews r "
        "JOIN users u ON u.id = r.user_id JOIN food_items f ON f.id = r.food_id ORDER BY r.id DESC").fetchall()
    return [{**_serialize(r), "food_name": r["food_name"], "email": r["email"]} for r in rows]
