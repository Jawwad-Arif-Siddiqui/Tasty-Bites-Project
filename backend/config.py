"""Central configuration for the Tasty Bites backend.

Everything that is a business rule or a tunable setting lives here so the rest
of the code never contains "magic" numbers or strings.
"""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIR = BASE_DIR.parent / "frontend"


def _load_env_file(path):
    """Read KEY=VALUE lines from backend/.env (real environment variables win). Keeps secrets out of the code."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


_load_env_file(BASE_DIR / ".env")

# --- application settings (override with environment variables) -------------
DB_PATH = os.environ.get("TB_DB_PATH", str(BASE_DIR / "tasty_bites.db"))
SECRET_KEY = os.environ.get("TB_SECRET_KEY", "change-this-secret-in-production")
CORS_ORIGIN = os.environ.get("TB_CORS_ORIGIN", "*")
TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60  # login stays valid for 7 days
PASSWORD_MIN_LENGTH = 6
PASSWORD_HASH_ITERATIONS = 150_000

# Demo administrator, created automatically when no admin exists yet.
ADMIN_EMAIL = os.environ.get("TB_ADMIN_EMAIL", "admin@tastybites.com")
ADMIN_PASSWORD = os.environ.get("TB_ADMIN_PASSWORD", "admin123")

# Karachi is UTC+5. Used to bucket orders into local days and hours in reports.
LOCAL_UTC_OFFSET_HOURS = 5

# --- AI chatbot (OpenAI). Leave the key empty to use the built-in rule-based assistant ---
# Placeholder texts people leave in .env count as "no key", so the site simply uses the offline assistant.
_PLACEHOLDER_KEYS = {"", "youapikey", "yourapikey", "your_api_key", "your-api-key", "your_key_here", "paste_your_key_here"}


def _clean_key(value):
    value = (value or "").strip()
    return "" if value.lower() in _PLACEHOLDER_KEYS else value


OPENAI_API_KEY = _clean_key(os.environ.get("TB_OPENAI_API_KEY") or os.environ.get("OPENAI_API_KEY", ""))
OPENAI_MODEL = os.environ.get("TB_OPENAI_MODEL", "gpt-4o-mini")
OPENAI_BASE_URL = os.environ.get("TB_OPENAI_BASE_URL", "https://api.openai.com").rstrip("/")
OPENAI_TIMEOUT_SECONDS = 20
CHAT_HISTORY_TURNS = 6
CHAT_MAX_MESSAGE_LENGTH = 300
CHAT_RATE_LIMIT = (20, 60)  # messages per seconds, per visitor

# --- ordering rules ----------------------------------------------------------
FREE_DELIVERY_THRESHOLD = 1500  # order value (after discount) that unlocks free delivery
DELIVERY_FEE = 100
MAX_QTY_PER_ITEM = 20
DEFAULT_LOW_STOCK = 5
DEFAULT_STOCK = 40

PROMO_CODES = {
    "TASTY10": {"type": "percent", "value": 10, "label": "10% off your order"},
    "FREESHIP": {"type": "free_delivery", "value": 0, "label": "Free delivery"},
}

ORDER_STATUSES = ["Pending", "Preparing", "On the way", "Delivered", "Cancelled"]
# status -> statuses it may move to. Delivered and Cancelled are final.
ORDER_TRANSITIONS = {
    "Pending": ["Preparing", "Cancelled"],
    "Preparing": ["On the way", "Cancelled"],
    "On the way": ["Delivered", "Cancelled"],
    "Delivered": [],
    "Cancelled": [],
}

# --- catalogue metadata ------------------------------------------------------
CATEGORIES = [
    {"key": "fastfood", "name": "Fast Food", "emoji": "🍔", "title": "Fast Food Specials", "tagline": "Top burgers & pizzas in town"},
    {"key": "bbq", "name": "BBQ", "emoji": "🍢", "title": "Authentic BBQ", "tagline": "Freshly grilled tikka and kababs"},
    {"key": "desi", "name": "Desi", "emoji": "🍛", "title": "Desi Kitchen", "tagline": "Biryani, karahi and ghar-jaisa taste"},
    {"key": "chinese", "name": "Chinese", "emoji": "🍜", "title": "Desi Chinese", "tagline": "Woks, noodles and soups"},
    {"key": "sweets", "name": "Sweets", "emoji": "🍰", "title": "Sweets & Desserts", "tagline": "Cakes, mithai and ice creams"},
    {"key": "drinks", "name": "Drinks", "emoji": "🥤", "title": "Drinks & Shakes", "tagline": "Cold, fresh and refreshing"},
]
CATEGORY_NAMES = [c["name"] for c in CATEGORIES]

FOOD_TAGS = ["", "Bestseller", "Popular", "Spicy", "New", "Chef Pick"]

# Optional extras a customer can add to a dish. Prices are enforced on the server.
ADDONS = {
    "Fast Food": [{"id": "fries", "label": "Large Fries", "price": 150}, {"id": "drink", "label": "Cold Drink", "price": 100}, {"id": "dip", "label": "Garlic Dip", "price": 50}],
    "BBQ": [{"id": "paratha", "label": "Puri Paratha", "price": 40}, {"id": "raita", "label": "Extra Raita", "price": 30}, {"id": "chutney", "label": "Mint Chutney", "price": 20}],
    "Desi": [{"id": "naan", "label": "Tandoori Naan", "price": 40}, {"id": "raita", "label": "Extra Raita", "price": 30}, {"id": "salad", "label": "Kachumber Salad", "price": 60}],
    "Chinese": [{"id": "rice", "label": "Egg Fried Rice", "price": 250}, {"id": "sauce", "label": "Chili Garlic Sauce", "price": 40}],
    "Sweets": [{"id": "cream", "label": "Whipped Cream", "price": 60}, {"id": "choco", "label": "Chocolate Sauce", "price": 50}],
    "Drinks": [{"id": "ice", "label": "Extra Ice", "price": 0}, {"id": "shot", "label": "Extra Shot", "price": 80}],
}
