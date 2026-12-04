"""SQLite access: connection helper, schema creation and safe migrations.

`init_db` can run against a brand-new file or against a database created by an
older version of the project; it only adds what is missing and never drops data.
"""
import sqlite3
from contextlib import contextmanager

import config
import security
from seed_data import menu_items

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    role TEXT NOT NULL DEFAULT 'customer',
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS food_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'Available',
    description TEXT DEFAULT '',
    tag TEXT DEFAULT '',
    restaurant TEXT DEFAULT '',
    delivery_time TEXT DEFAULT '',
    delivery_fee INTEGER NOT NULL DEFAULT 0,
    stock INTEGER,
    low_stock_threshold INTEGER NOT NULL DEFAULT 5,
    is_veg INTEGER NOT NULL DEFAULT 0,
    spice_level INTEGER NOT NULL DEFAULT 0,
    keywords TEXT DEFAULT '',
    created_at TEXT
);
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    total_amount REAL NOT NULL,
    delivery_address TEXT,
    status TEXT NOT NULL DEFAULT 'Pending',
    order_date TEXT DEFAULT CURRENT_TIMESTAMP,
    subtotal REAL,
    discount REAL NOT NULL DEFAULT 0,
    delivery_fee REAL NOT NULL DEFAULT 0,
    promo_code TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT 'Cash on delivery'
);
CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    product_name TEXT NOT NULL,
    price REAL NOT NULL,
    quantity INTEGER NOT NULL,
    food_id INTEGER
);
CREATE TABLE IF NOT EXISTS order_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id),
    status TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT DEFAULT '',
    admin_reply TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (food_id, user_id)
);
CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    food_id INTEGER NOT NULL REFERENCES food_items(id) ON DELETE CASCADE,
    change INTEGER NOT NULL,
    balance INTEGER NOT NULL,
    reason TEXT NOT NULL,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
"""

# Created after the migration, because older tables may not have these columns yet.
INDEXES = """
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_items_food ON order_items(food_id);
CREATE INDEX IF NOT EXISTS idx_reviews_food ON reviews(food_id);
CREATE INDEX IF NOT EXISTS idx_history_order ON order_status_history(order_id);
"""

# Columns older databases are missing. (table, column, definition)
_ADDED_COLUMNS = [
    ("users", "phone", "TEXT"),
    ("users", "created_at", "TEXT"),
    ("food_items", "description", "TEXT DEFAULT ''"),
    ("food_items", "tag", "TEXT DEFAULT ''"),
    ("food_items", "restaurant", "TEXT DEFAULT ''"),
    ("food_items", "delivery_time", "TEXT DEFAULT ''"),
    ("food_items", "delivery_fee", "INTEGER NOT NULL DEFAULT 0"),
    ("food_items", "stock", "INTEGER"),
    ("food_items", "low_stock_threshold", "INTEGER NOT NULL DEFAULT 5"),
    ("food_items", "is_veg", "INTEGER NOT NULL DEFAULT 0"),
    ("food_items", "spice_level", "INTEGER NOT NULL DEFAULT 0"),
    ("food_items", "keywords", "TEXT DEFAULT ''"),
    ("food_items", "created_at", "TEXT"),
    ("orders", "subtotal", "REAL"),
    ("orders", "discount", "REAL NOT NULL DEFAULT 0"),
    ("orders", "delivery_fee", "REAL NOT NULL DEFAULT 0"),
    ("orders", "promo_code", "TEXT DEFAULT ''"),
    ("orders", "phone", "TEXT DEFAULT ''"),
    ("orders", "notes", "TEXT DEFAULT ''"),
    ("orders", "payment_method", "TEXT NOT NULL DEFAULT 'Cash on delivery'"),
    ("order_items", "food_id", "INTEGER"),
]

_LEGACY_STOCK = {"Available": config.DEFAULT_STOCK, "Limited": config.DEFAULT_LOW_STOCK, "Sold Out": 0}


def connect(path=None):
    conn = sqlite3.connect(path or config.DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def transaction(conn):
    """Commit when the block succeeds, roll everything back when it raises."""
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise


def _columns(conn, table):
    return {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}


def _migrate_columns(conn):
    for table, column, definition in _ADDED_COLUMNS:
        if column not in _columns(conn, table):
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _backfill(conn):
    """Fill the new columns for rows that were created before they existed."""
    conn.execute("UPDATE users SET created_at = datetime('now') WHERE created_at IS NULL")
    conn.execute("UPDATE food_items SET created_at = datetime('now') WHERE created_at IS NULL")
    for status, stock in _LEGACY_STOCK.items():
        conn.execute("UPDATE food_items SET stock = ? WHERE stock IS NULL AND status = ?", (stock, status))
    conn.execute("UPDATE food_items SET stock = ? WHERE stock IS NULL", (config.DEFAULT_STOCK,))
    conn.execute("UPDATE orders SET subtotal = total_amount WHERE subtotal IS NULL")
    # link old order lines to menu items by name so reports and reviews work for them too
    conn.execute(
        "UPDATE order_items SET food_id = (SELECT id FROM food_items WHERE name = order_items.product_name) "
        "WHERE food_id IS NULL"
    )
    # every order needs at least one history row for the tracking timeline
    conn.execute(
        "INSERT INTO order_status_history (order_id, status, created_at) "
        "SELECT id, status, COALESCE(order_date, datetime('now')) FROM orders "
        "WHERE id NOT IN (SELECT order_id FROM order_status_history)"
    )
    # passwords from the first version were stored as plain text: hash them once
    for row in conn.execute("SELECT id, password FROM users").fetchall():
        if not security.is_hashed(row["password"]):
            conn.execute("UPDATE users SET password = ? WHERE id = ?", (security.hash_password(row["password"]), row["id"]))


def _seed_admin(conn):
    if conn.execute("SELECT 1 FROM users WHERE role = 'admin'").fetchone():
        return
    conn.execute(
        "INSERT OR IGNORE INTO users (first_name, last_name, email, password, role, created_at) "
        "VALUES ('Store', 'Admin', ?, ?, 'admin', datetime('now'))",
        (config.ADMIN_EMAIL, security.hash_password(config.ADMIN_PASSWORD)),
    )
    conn.execute("UPDATE users SET role = 'admin' WHERE email = ?", (config.ADMIN_EMAIL,))


def _seed_menu(conn):
    """Insert the starter dishes once. Later deletions by the admin are respected."""
    if conn.execute("SELECT value FROM meta WHERE key = 'menu_seeded'").fetchone():
        return
    for item in menu_items():
        existing = conn.execute("SELECT id FROM food_items WHERE name = ?", (item["name"],)).fetchone()
        if existing:
            continue
        conn.execute(
            "INSERT INTO food_items (name, category, price, image_url, status, description, tag, restaurant, "
            "delivery_time, delivery_fee, stock, low_stock_threshold, is_veg, spice_level, keywords, created_at) "
            "VALUES (:name, :category, :price, :image_url, 'Available', :description, :tag, :restaurant, "
            ":delivery_time, :delivery_fee, :stock, :low, :is_veg, :spice_level, :keywords, datetime('now'))",
            {**item, "low": config.DEFAULT_LOW_STOCK},
        )
    conn.execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('menu_seeded', '1')")


def sync_all_statuses(conn):
    """Keep food_items.status consistent with stock (Available / Limited / Sold Out)."""
    conn.execute(
        "UPDATE food_items SET status = CASE WHEN stock <= 0 THEN 'Sold Out' "
        "WHEN stock <= low_stock_threshold THEN 'Limited' ELSE 'Available' END"
    )


def init_db(conn):
    conn.executescript(SCHEMA)
    _migrate_columns(conn)
    conn.executescript(INDEXES)
    _backfill(conn)
    _seed_admin(conn)
    _seed_menu(conn)
    sync_all_statuses(conn)
    conn.commit()
