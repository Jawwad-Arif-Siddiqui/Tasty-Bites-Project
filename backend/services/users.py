"""Accounts: registration, login, profile and the admin customer list."""
import config
import security
from errors import ApiError, not_found
from utils import iso, now_sql
from validators import clean_email, clean_phone, clean_text


def public_user(row):
    return {"id": row["id"], "first_name": row["first_name"], "last_name": row["last_name"] or "",
            "email": row["email"], "phone": row["phone"] or "", "address": row["address"] or "", "role": row["role"]}


def _check_password(password):
    if not isinstance(password, str) or len(password) < config.PASSWORD_MIN_LENGTH:
        raise ApiError(f"Password must be at least {config.PASSWORD_MIN_LENGTH} characters", field="password")


def register(conn, data):
    first = clean_text(data.get("first_name"), "First name", required=True, max_len=40)
    last = clean_text(data.get("last_name"), "Last name", max_len=40)
    email = clean_email(data.get("email"))
    phone = clean_phone(data.get("phone"))
    _check_password(data.get("password"))
    if conn.execute("SELECT 1 FROM users WHERE LOWER(email) = ?", (email,)).fetchone():
        raise ApiError("This email is already registered", 409, field="email")
    user_id = conn.execute(
        "INSERT INTO users (first_name, last_name, email, password, phone, role, created_at) VALUES (?, ?, ?, ?, ?, 'customer', ?)",
        (first, last, email, security.hash_password(data["password"]), phone, now_sql()),
    ).lastrowid
    return conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()


def authenticate(conn, email, password):
    row = conn.execute("SELECT * FROM users WHERE LOWER(email) = ?", ((email or "").strip().lower(),)).fetchone()
    if not row or not security.verify_password(password or "", row["password"]):
        raise ApiError("Wrong email or password", 401)
    return row


def get_by_id(conn, user_id):
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not row:
        raise not_found("User")
    return row


def update_profile(conn, user_id, data):
    first = clean_text(data.get("first_name"), "First name", required=True, max_len=40)
    last = clean_text(data.get("last_name"), "Last name", max_len=40)
    phone = clean_phone(data.get("phone"))
    address = clean_text(data.get("address"), "Address", max_len=250)
    conn.execute("UPDATE users SET first_name = ?, last_name = ?, phone = ?, address = ? WHERE id = ?",
                 (first, last, phone, address, user_id))
    return get_by_id(conn, user_id)


def change_password(conn, user_id, current, new):
    row = get_by_id(conn, user_id)
    if not security.verify_password(current or "", row["password"]):
        raise ApiError("Your current password is wrong", 400, field="current_password")
    _check_password(new)
    conn.execute("UPDATE users SET password = ? WHERE id = ?", (security.hash_password(new), user_id))


def profile_stats(conn, user_id):
    row = conn.execute(
        "SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount), 0) AS spent FROM orders WHERE user_id = ? AND status != 'Cancelled'",
        (user_id,)).fetchone()
    reviews = conn.execute("SELECT COUNT(*) FROM reviews WHERE user_id = ?", (user_id,)).fetchone()[0]
    return {"orders": row["orders"], "spent": round(row["spent"], 2), "reviews": reviews}


def list_customers(conn):
    rows = conn.execute(
        "SELECT u.*, COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN o.total_amount END), 0) AS spent, "
        "MAX(o.order_date) AS last_order FROM users u LEFT JOIN orders o ON o.user_id = u.id "
        "WHERE u.role = 'customer' GROUP BY u.id ORDER BY spent DESC, u.id DESC").fetchall()
    return [{"id": r["id"], "name": f"{r['first_name']} {r['last_name'] or ''}".strip(), "email": r["email"],
             "phone": r["phone"] or "", "orders": r["orders"], "spent": round(r["spent"], 2),
             "last_order": iso(r["last_order"]), "joined": iso(r["created_at"])} for r in rows]
