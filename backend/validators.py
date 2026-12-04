"""Small, reusable input validators. Each raises ApiError with a friendly message."""
import re

from errors import ApiError

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[0-9+\-\s()]{7,20}$")


def clean_text(value, field, *, required=False, max_len=200):
    text = (value or "").strip() if isinstance(value, str) or value is None else str(value).strip()
    if required and not text:
        raise ApiError(f"{field} is required", field=field)
    if len(text) > max_len:
        raise ApiError(f"{field} must be at most {max_len} characters", field=field)
    return text


def clean_email(value):
    email = clean_text(value, "Email", required=True, max_len=120).lower()
    if not _EMAIL_RE.match(email):
        raise ApiError("Please enter a valid email address", field="email")
    return email


def clean_phone(value, *, required=False):
    phone = clean_text(value, "Phone", required=required, max_len=20)
    if phone and not _PHONE_RE.match(phone):
        raise ApiError("Please enter a valid phone number", field="phone")
    return phone


def clean_int(value, field, *, minimum=None, maximum=None):
    try:
        number = int(value)
    except (TypeError, ValueError):
        raise ApiError(f"{field} must be a whole number", field=field)
    if minimum is not None and number < minimum:
        raise ApiError(f"{field} must be at least {minimum}", field=field)
    if maximum is not None and number > maximum:
        raise ApiError(f"{field} must be at most {maximum}", field=field)
    return number


def clean_price(value, field="Price"):
    try:
        price = float(value)
    except (TypeError, ValueError):
        raise ApiError(f"{field} must be a number", field=field)
    if price <= 0 or price > 1_000_000:
        raise ApiError(f"{field} must be greater than 0", field=field)
    return round(price, 2)


def require_choice(value, choices, field):
    if value not in choices:
        raise ApiError(f"{field} must be one of: {', '.join(choices)}", field=field)
    return value
