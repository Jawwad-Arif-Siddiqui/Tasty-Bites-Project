"""Menu items: listing, search, and admin create / update / delete."""
import config
from errors import not_found
from services import inventory
from utils import iso, like_pattern, now_sql
from validators import clean_int, clean_price, clean_text, require_choice

_SELECT = """
SELECT f.*, COALESCE(r.avg_rating, 0) AS rating, COALESCE(r.cnt, 0) AS review_count, COALESCE(s.sold, 0) AS sold
FROM food_items f
LEFT JOIN (SELECT food_id, AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM reviews GROUP BY food_id) r ON r.food_id = f.id
LEFT JOIN (
    SELECT oi.food_id, SUM(oi.quantity) AS sold FROM order_items oi
    JOIN orders o ON o.id = oi.order_id WHERE o.status != 'Cancelled' GROUP BY oi.food_id
) s ON s.food_id = f.id
"""

_SORTS = {
    "popular": "sold DESC, f.id ASC",
    "rating": "(review_count > 0) DESC, rating DESC, review_count DESC, f.id ASC",
    "price_asc": "f.price ASC, f.id ASC",
    "price_desc": "f.price DESC, f.id ASC",
    "newest": "f.id DESC",
}


def serialize(row, *, admin=False):
    data = {
        "id": row["id"], "name": row["name"], "category": row["category"], "price": row["price"],
        "image_url": row["image_url"] or "", "description": row["description"] or "", "tag": row["tag"] or "",
        "restaurant": row["restaurant"] or "Tasty Bites", "delivery_time": row["delivery_time"] or "25-35 mins",
        "status": row["status"], "is_veg": bool(row["is_veg"]), "spice_level": row["spice_level"],
        "rating": round(row["rating"], 1) if row["review_count"] else None,
        "review_count": row["review_count"], "sold": row["sold"],
        # customers only see the number when it is low, to create honest urgency
        "stock_left": row["stock"] if row["status"] == "Limited" else None,
    }
    if admin:
        data.update({"stock": row["stock"], "low_stock_threshold": row["low_stock_threshold"],
                     "keywords": row["keywords"] or "", "created_at": iso(row["created_at"])})
    return data


def list_foods(conn, *, category=None, query=None, veg=False, sort="popular", admin=False):
    where, params = [], []
    if category:
        where.append("f.category = ?")
        params.append(category)
    if veg:
        where.append("f.is_veg = 1")
    if query:
        pattern = like_pattern(query.strip().lower())
        where.append("(LOWER(f.name) LIKE ? ESCAPE '\\' OR LOWER(f.category) LIKE ? ESCAPE '\\' "
                     "OR LOWER(f.restaurant) LIKE ? ESCAPE '\\' OR LOWER(f.keywords) LIKE ? ESCAPE '\\')")
        params += [pattern] * 4
    sql = _SELECT + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY " + _SORTS.get(sort, _SORTS["popular"])
    return [serialize(row, admin=admin) for row in conn.execute(sql, params).fetchall()]


def get_food(conn, food_id, *, admin=False):
    row = conn.execute(_SELECT + " WHERE f.id = ?", (food_id,)).fetchone()
    if not row:
        raise not_found("Menu item")
    return serialize(row, admin=admin)


def _clean(data):
    category = require_choice(data.get("category"), config.CATEGORY_NAMES, "Category")
    tag = clean_text(data.get("tag"), "Badge", max_len=20)
    if tag and tag not in config.FOOD_TAGS:
        tag = ""
    return {
        "name": clean_text(data.get("name"), "Name", required=True, max_len=80),
        "category": category,
        "price": clean_price(data.get("price")),
        "image_url": clean_text(data.get("image_url"), "Image", max_len=1_500_000),
        "description": clean_text(data.get("description"), "Description", max_len=160),
        "tag": tag,
        "restaurant": clean_text(data.get("restaurant"), "Restaurant", max_len=60) or "Tasty Bites",
        "delivery_time": clean_text(data.get("delivery_time"), "Delivery time", max_len=20) or "25-35 mins",
        "is_veg": 1 if data.get("is_veg") in (True, 1, "1", "true") else 0,
        "spice_level": clean_int(data.get("spice_level", 0), "Spice level", minimum=0, maximum=3),
        "keywords": clean_text(data.get("keywords"), "Keywords", max_len=200),
    }


def create_food(conn, data):
    values = _clean(data)
    stock = clean_int(data.get("stock", config.DEFAULT_STOCK), "Stock", minimum=0, maximum=100_000)
    threshold = clean_int(data.get("low_stock_threshold", config.DEFAULT_LOW_STOCK), "Low stock alert", minimum=0, maximum=10_000)
    cursor = conn.execute(
        "INSERT INTO food_items (name, category, price, image_url, description, tag, restaurant, delivery_time, "
        "is_veg, spice_level, keywords, stock, low_stock_threshold, status, created_at) "
        "VALUES (:name, :category, :price, :image_url, :description, :tag, :restaurant, :delivery_time, "
        ":is_veg, :spice_level, :keywords, :stock, :threshold, :status, :created_at)",
        {**values, "stock": stock, "threshold": threshold,
         "status": inventory.stock_status(stock, threshold), "created_at": now_sql()},
    )
    food_id = cursor.lastrowid
    if stock:
        conn.execute(
            "INSERT INTO stock_movements (food_id, change, balance, reason, note, created_at) VALUES (?, ?, ?, 'initial', 'Item created', ?)",
            (food_id, stock, stock, now_sql()),
        )
    return get_food(conn, food_id, admin=True)


def update_food(conn, food_id, data):
    get_food(conn, food_id)  # 404 if missing
    values = _clean(data)
    conn.execute(
        "UPDATE food_items SET name=:name, category=:category, price=:price, image_url=:image_url, "
        "description=:description, tag=:tag, restaurant=:restaurant, delivery_time=:delivery_time, "
        "is_veg=:is_veg, spice_level=:spice_level, keywords=:keywords WHERE id=:id",
        {**values, "id": food_id},
    )
    if "low_stock_threshold" in data:
        inventory.set_threshold(conn, food_id, clean_int(data["low_stock_threshold"], "Low stock alert", minimum=0, maximum=10_000))
    if data.get("stock") not in (None, ""):
        inventory.adjust(conn, food_id, set_to=clean_int(data["stock"], "Stock", minimum=0, maximum=100_000),
                         reason="adjustment", note="Edited in menu form")
    return get_food(conn, food_id, admin=True)


def delete_food(conn, food_id):
    get_food(conn, food_id)
    conn.execute("DELETE FROM food_items WHERE id = ?", (food_id,))  # reviews and stock log cascade
    conn.execute("UPDATE order_items SET food_id = NULL WHERE food_id = ?", (food_id,))  # keep order history readable
