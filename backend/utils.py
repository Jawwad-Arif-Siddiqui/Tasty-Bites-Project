"""Tiny helpers shared by services and routes."""
from datetime import datetime, timedelta, timezone

import config

_SQL_FORMAT = "%Y-%m-%d %H:%M:%S"


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def now_sql():
    """Current UTC time in the format stored in SQLite."""
    return utcnow().strftime(_SQL_FORMAT)


def parse_sql(value):
    return datetime.strptime(value[:19].replace("T", " "), _SQL_FORMAT) if value else None


def iso(value):
    """'2026-01-31 14:05:00' -> '2026-01-31T14:05:00Z' (what browsers parse reliably)."""
    return value[:19].replace(" ", "T") + "Z" if value else None


def to_local(dt):
    return dt + timedelta(hours=config.LOCAL_UTC_OFFSET_HOURS)


def like_pattern(text):
    """Escape LIKE wildcards in user input and wrap for a contains-search."""
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def money(value):
    return round(float(value or 0), 2)
