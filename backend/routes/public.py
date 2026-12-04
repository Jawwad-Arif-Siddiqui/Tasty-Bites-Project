"""Public storefront endpoints: configuration, menu, reviews, cart quote, chatbot."""
from flask import Blueprint, g, request

import config
from database import transaction
from routes.helpers import RateLimiter, get_db, json_body, login_required, ok, optional_user
from services import assistant, catalog, llm, orders, reviews

bp = Blueprint("public", __name__, url_prefix="/api")
chat_limiter = RateLimiter(*config.CHAT_RATE_LIMIT)


@bp.get("/health")
def health():
    return ok(status="running")


@bp.get("/config")
def site_config():
    return ok(
        categories=config.CATEGORIES, addons=config.ADDONS,
        delivery={"fee": config.DELIVERY_FEE, "free_over": config.FREE_DELIVERY_THRESHOLD},
        promos=[{"code": code, "label": p["label"]} for code, p in config.PROMO_CODES.items()],
        max_qty=config.MAX_QTY_PER_ITEM, statuses=config.ORDER_STATUSES,
        order_transitions=config.ORDER_TRANSITIONS, food_tags=config.FOOD_TAGS,
        chat_engine="openai" if llm.is_enabled() else "rules",
    )


@bp.get("/foods")
def list_foods():
    args = request.args
    foods = catalog.list_foods(get_db(), category=args.get("category"), query=args.get("q"),
                               veg=args.get("veg") == "1", sort=args.get("sort", "popular"))
    return ok(foods=foods)


@bp.get("/foods/<int:food_id>")
def get_food(food_id):
    return ok(food=catalog.get_food(get_db(), food_id))


@bp.get("/foods/<int:food_id>/reviews")
def food_reviews(food_id):
    user = optional_user()
    return ok(**reviews.list_for_food(get_db(), food_id, user["id"] if user else None))


@bp.post("/foods/<int:food_id>/reviews")
@login_required
def add_review(food_id):
    data = json_body()
    with transaction(get_db()) as conn:
        reviews.save(conn, g.user["id"], food_id, data.get("rating"), data.get("comment"))
    return ok(**reviews.list_for_food(get_db(), food_id, g.user["id"]))


@bp.post("/cart/quote")
def quote():
    data = json_body()
    priced = orders.price_cart(get_db(), data.get("items"), data.get("promo_code"))
    return ok(quote=priced)


@bp.post("/chat")
def chat():
    data = json_body()
    user = optional_user()
    chat_limiter.check(f"user:{user['id']}" if user else f"ip:{request.remote_addr}")
    context = data.get("context") if isinstance(data.get("context"), dict) else None
    result = assistant.chat(get_db(), data.get("message"), data.get("history"), context, dict(user) if user else None)
    return ok(**result)
