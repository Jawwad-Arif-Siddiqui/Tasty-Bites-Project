"""Food recommendation chatbot.

A rule-based natural-language engine that runs fully offline. It understands
budgets ("under 500"), categories, dietary and spice preferences, moods
("rainy day"), group sizes ("for 4 people") and short follow-ups ("cheaper",
"show more"), and it personalises results from the customer's order history.
"""
import math
import re
from collections import Counter

import config
from services import catalog, orders as order_service

MAIN_CATEGORIES = ("Fast Food", "BBQ", "Desi", "Chinese")
MAX_MESSAGE_LENGTH = 300
RESULT_LIMIT = 4

CATEGORY_WORDS = {
    "Fast Food": ["burger", "burgers", "pizza", "pizzas", "fries", "zinger", "sandwich", "fast food", "fastfood", "cheeseburger"],
    "BBQ": ["bbq", "barbecue", "tikka", "kabab", "kababs", "kebab", "kebabs", "grill", "grilled", "seekh", "boti", "ribs", "wings", "chops"],
    "Desi": ["desi", "biryani", "biriyani", "karahi", "nihari", "pulao", "curry", "samosa", "handi", "rice dish"],
    "Chinese": ["chinese", "noodles", "chowmein", "manchurian", "dumplings", "dumpling", "soup", "fried rice", "chili", "chilli"],
    "Sweets": ["sweet", "sweets", "dessert", "desserts", "cake", "cakes", "ice cream", "icecream", "donut", "donuts", "mithai", "gulab jamun", "cheesecake", "kulfi"],
    "Drinks": ["drink", "drinks", "shake", "shakes", "milkshake", "juice", "lemonade", "latte", "coffee", "smoothie", "margarita", "thirsty", "beverage"],
}
_SINGULAR_TERMS = ("burger", "pizza", "biryani", "karahi", "cake")
SPELLING = {"kebab": "kabab", "kebabs": "kabab", "biriyani": "biryani", "chilli": "chili", "icecream": "ice cream", "donuts": "donut"}

# mood word/phrase -> keywords to look for in the dish keywords column
MOOD_TERMS = [
    (r"\b(light|healthy|diet)\b", ["light"]),
    (r"\b(comfort|cosy|cozy|rain|rainy|winter|cold weather|cold day)\b", ["comfort", "rainy", "winter"]),
    (r"\b(party|family|group|sharing|share|gathering)\b", ["sharing", "family"]),
    (r"\b(hungry|starving|filling|heavy|full meal|lunch|dinner)\b", ["filling"]),
    (r"\b(snack|snacks|starter|tea time|evening)\b", ["snack"]),
    (r"\b(summer|hot day|thirsty|refreshing|cool)\b", ["summer", "cold", "refreshing"]),
    (r"\b(birthday|celebration|celebrate|party cake)\b", ["birthday", "celebration"]),
]
STOP_WORDS = set("""a an the i me my we us you your is are am be to for of on in at it its and or with without some any
want need like give show suggest recommend something anything please can could would should tell what whats which good best nice
food eat eating order get have has had something under below less than within upto up rs pkr rupees budget around about max
cheaper cheap spicier spicy hot mild milder more another else other different next vegetarian veg people persons pax guests
friends members person today now tonight really very just maybe also do does dish dishes item items menu one two three four five
six seven eight nine ten top popular trending new latest bestseller rated option options ones stuff things suggestions suggestion alternative alternatives surprise""".split())

GREETING_RE = re.compile(r"^\s*(hi|hello|hey|hii+|salam|assalam\S*|aoa|good (morning|afternoon|evening))\b")
THANKS_RE = re.compile(r"\b(thanks|thank you|thx|shukriya|jazak\S*)\b")
BYE_RE = re.compile(r"\b(bye|goodbye|see you|allah hafiz|khuda hafiz)\b")
HELP_RE = re.compile(r"\b(help|what can you do|how does this work|who are you)\b")
ORDER_STATUS_RE = re.compile(r"\b(track|where is my|my order|order status|status of|how long)\b")
DELIVERY_RE = re.compile(r"\b(delivery (charge|fee|time|cost)|free delivery|how much (is )?delivery|shipping)\b")
PROMO_RE = re.compile(r"\b(promo|coupon|discount|voucher|offer|deal|code)\b")
PAYMENT_RE = re.compile(r"\b(payment|pay |cash|card|cod)\b")

QUICK_REPLIES = ["Under Rs. 500", "Something spicy", "Best sellers", "Desserts", "Cold drinks", "For 4 people", "Vegetarian options"]


# ---------------------------------------------------------------- parsing ---
def _to_amount(number, suffix):
    value = float(number.replace(",", ""))
    return int(value * 1000) if suffix and suffix.lower() == "k" else int(value)


def _find_budget(text):
    patterns = [
        r"(?:under|below|less than|within|upto|up to|max|maximum|budget(?: of)?|around|about)\s*(?:rs\.?|pkr)?\s*(\d[\d,]*\.?\d*)\s*(k)?\b",
        r"(?:rs\.?|pkr)\s*(\d[\d,]*\.?\d*)\s*(k)?\b",
        r"\b(\d[\d,]*\.?\d*)\s*(k)?\s*(?:rs|rupees|pkr)\b",
    ]
    for pattern in patterns:
        match = re.search(pattern, text)
        if match:
            amount = _to_amount(match.group(1), match.group(2))
            if amount > 0:
                return amount
    return None


def _find_people(text):
    match = re.search(r"\b(?:for|serves?|feed)\s+(\d{1,2})\b", text) or re.search(r"\b(\d{1,2})\s*(?:people|persons|pax|guests|friends|members)\b", text)
    if match:
        return max(1, min(int(match.group(1)), 30))
    if re.search(r"\b(family)\b", text):
        return 4
    if re.search(r"\b(couple|date night)\b", text):
        return 2
    return None


def parse_query(message):
    """Turn a free-text message into structured filters."""
    text = message.lower().strip()
    query = {"budget": _find_budget(text), "categories": [], "terms": [], "veg": False, "spice": None,
             "sort": None, "people": _find_people(text), "new": False}
    padded = f" {text} "
    for category, words in CATEGORY_WORDS.items():
        if any(f" {w} " in padded or re.search(rf"\b{re.escape(w)}s?\b", text) for w in words):
            query["categories"].append(category)

    query["veg"] = bool(re.search(r"\b(vegetarian|veg|veggie|meatless)\b", text)) and not re.search(r"non[- ]?veg", text)
    if re.search(r"\b(not spicy|mild|milder|kam mirch|less spicy|no spice)\b", text):
        query["spice"] = "mild"
    elif re.search(r"\b(spicy|spicier|hot|teekha|fiery|chatpata)\b", text) and not re.search(r"hot (day|weather)", text):
        query["spice"] = "hot"
    if re.search(r"\b(cheapest|cheap|affordable|low price|inexpensive)\b", text):
        query["sort"] = "cheap"
    elif re.search(r"\b(best rated|top rated|highest rated|rating|rated)\b", text):
        query["sort"] = "top"
    elif re.search(r"\b(best seller|bestseller|best sellers|popular|trending|famous|most ordered|best)\b", text):
        query["sort"] = "popular"
    query["new"] = bool(re.search(r"\b(new|latest|just added)\b", text))

    terms = []
    for pattern, mood_terms in MOOD_TERMS:
        if re.search(pattern, text):
            terms += mood_terms
    for token in re.findall(r"[a-z]+", text):
        token = SPELLING.get(token, token)
        if token.endswith("s") and token[:-1] in _SINGULAR_TERMS:
            token = token[:-1]
        if len(token) > 2 and token not in STOP_WORDS and token not in terms:
            terms.append(token)
    # words that only describe a category are matched through the category filter
    category_tokens = {t for words in CATEGORY_WORDS.values() for w in words for t in w.split()}
    query["terms"] = [t for t in terms if t not in category_tokens or t in _SINGULAR_TERMS][:6]
    return query


def _is_follow_up(query, text, context):
    """A short message without its own topic, sent after we already showed results."""
    if not context or not context.get("filters"):
        return False
    return not query["categories"] and not query["terms"] and bool(
        re.search(r"\b(more|another|else|other|different|next|cheaper|cheap|spicier|milder|mild|less|veg|vegetarian|spicy|under|below|budget)\b", text)
        or query["budget"])


def _merge_follow_up(query, text, context):
    base = dict(context["filters"])
    shown_prices = context.get("prices") or []
    if query["budget"]:
        base["budget"] = query["budget"]
    elif re.search(r"\b(cheaper|cheap|less expensive|lower)\b", text) and shown_prices:
        base["budget"] = max(50, int(min(shown_prices) * 0.85))
    if query["spice"]:
        base["spice"] = query["spice"]
    if query["veg"]:
        base["veg"] = True
    if query["sort"]:
        base["sort"] = query["sort"]
    return base


# ---------------------------------------------------------------- ranking ---
def _user_profile(conn, user_id):
    if not user_id:
        return {"categories": Counter(), "recent": set()}
    rows = conn.execute(
        "SELECT oi.food_id, f.category, oi.quantity FROM order_items oi JOIN orders o ON o.id = oi.order_id "
        "JOIN food_items f ON f.id = oi.food_id WHERE o.user_id = ? AND o.status != 'Cancelled' ORDER BY o.id DESC LIMIT 60",
        (user_id,)).fetchall()
    categories = Counter()
    for row in rows:
        categories[row["category"]] += row["quantity"]
    return {"categories": categories, "recent": {row["food_id"] for row in rows[:10]}}


def _score(food, query, profile):
    name = food["name"].lower()
    haystack = f"{food['category']} {food['description']} {food.get('keywords', '')}".lower()
    score = 0.0
    for term in query["terms"]:
        if term in name:
            score += 4
        elif term in haystack:
            score += 2
    if query["spice"] == "hot":
        score += food["spice_level"] * 1.5
    elif query["spice"] == "mild":
        score += (3 - food["spice_level"]) * 1.2
    if query["new"] and food["tag"] == "New":
        score += 3
    score += 0.45 * math.log1p(food["sold"])
    if food["review_count"]:
        score += (food["rating"] - 3) * (0.9 if query["sort"] == "top" else 0.45)
    score += {"Bestseller": 1.0, "Popular": 0.8, "Chef Pick": 1.2}.get(food["tag"], 0)
    if query["sort"] == "popular":
        score += 0.8 * math.log1p(food["sold"]) + (1 if food["tag"] in ("Bestseller", "Popular") else 0)
    if query["sort"] == "cheap":
        score += max(0.0, 3 - food["price"] / 400)
    if not query["categories"] and profile["categories"]:
        top = profile["categories"].most_common(2)
        if food["category"] in [c for c, _ in top]:
            score += 1.5
    if food["id"] in profile["recent"]:
        score -= 0.8
    return score


def _candidates(foods, query, *, relax_budget=False, exclude=()):
    result = []
    for food in foods:
        if food["status"] == "Sold Out" or food["id"] in exclude:
            continue
        if query["categories"] and food["category"] not in query["categories"]:
            continue
        if query["veg"] and not food["is_veg"]:
            continue
        if query["spice"] == "hot" and food["spice_level"] < 2:
            continue
        if query["spice"] == "mild" and food["spice_level"] > 1:
            continue
        if query["budget"] and not relax_budget and food["price"] > query["budget"]:
            continue
        result.append(food)
    return result


def _matching_terms(food, query):
    text = f"{food['name']} {food['category']} {food['description']} {food.get('keywords', '')}".lower()
    return [t for t in query["terms"] if t in text]


def _rank(foods, query, profile, limit=RESULT_LIMIT):
    if query["sort"] == "cheap":
        return sorted(foods, key=lambda f: (f["price"], f["id"]))[:limit]
    ranked = sorted(foods, key=lambda f: (-_score(f, query, profile), -f["sold"], f["id"]))
    if query["terms"]:
        matched = [f for f in ranked if _matching_terms(f, query)]
        # with two or more real matches show only those; otherwise pad with the next best dishes
        ranked = matched if len(matched) >= 2 else matched + [f for f in ranked if f not in matched]
    return ranked[:limit]


def _reason(food, query, profile):
    if query["spice"] == "hot" and food["spice_level"] >= 2:
        return "Spice level " + "🌶️" * food["spice_level"]
    if query["spice"] == "mild":
        return "Mild and gentle"
    if query["veg"]:
        return "Vegetarian"
    if query["sort"] == "cheap":
        return f"Only Rs. {int(food['price']):,}"
    matches = _matching_terms(food, query)
    if matches and matches[0] not in food["name"].lower():
        return f"Great for '{matches[0]}'"
    if food["tag"] == "New":
        return "New on the menu"
    if food["review_count"] and food["rating"] >= 4.5:
        return f"Rated {food['rating']} by {food['review_count']} customers"
    if food["sold"] >= 3:
        return f"Ordered {food['sold']} times"
    if food["category"] in dict(profile["categories"].most_common(2)):
        return f"Because you enjoy {food['category']}"
    if query["budget"]:
        return f"Fits your Rs. {query['budget']:,} budget"
    return food["tag"] or food["restaurant"]


def _build_combo(foods, query, profile):
    people = query["people"]
    mains = _rank([f for f in foods if f["category"] in MAIN_CATEGORIES], query, profile, limit=3)
    if not mains:  # e.g. a vegetarian request with no vegetarian mains left
        mains = _rank([f for f in foods if f["category"] != "Drinks"], query, profile, limit=3)
    drinks = _rank([f for f in foods if f["category"] == "Drinks"], {**query, "terms": []}, profile, limit=1)
    if not mains:
        return []
    portions = max(1, math.ceil(people / 2))
    quantities = {f["id"]: 0 for f in mains}
    for i in range(portions):
        quantities[mains[i % len(mains)]["id"]] += 1
    combo = [(f, quantities[f["id"]]) for f in mains if quantities[f["id"]]]
    if drinks:
        combo.append((drinks[0], min(people, config.MAX_QTY_PER_ITEM)))
    total = sum(f["price"] * q for f, q in combo)
    if query["budget"] and total > query["budget"] and drinks:
        combo = combo[:-1]  # drop the drinks first to stay near the budget
    return combo


# ---------------------------------------------------------------- replies ---
def _slim(food, reason="", quantity=None):
    data = {k: food[k] for k in ("id", "name", "price", "image_url", "category", "restaurant", "rating", "review_count",
                                  "status", "is_veg", "spice_level", "delivery_time")}
    data["reason"] = reason
    if quantity:
        data["quantity"] = quantity
    return data


def _pick(options, seed):
    return options[seed % len(options)]


def _intro(query, count, seed):
    if query["people"] and query["people"] >= 3:
        return f"Here's a spread that should feed {query['people']} people nicely 🍽️"
    if query["budget"]:
        return _pick([f"Great picks under Rs. {query['budget']:,} 👇", f"Here's what I found within Rs. {query['budget']:,}:"], seed)
    if query["spice"] == "hot":
        return "Bring the heat! 🌶️ These have real kick:"
    if query["spice"] == "mild":
        return "Nice and mild, easy on the spice 😌"
    if query["veg"]:
        return "Vegetarian favourites coming up 🥗"
    if "Sweets" in query["categories"]:
        return "Sweet tooth alert 🍰 Try these:"
    if "Drinks" in query["categories"]:
        return "Something refreshing 🥤 Here you go:"
    if query["sort"] == "popular":
        return "These are what everyone keeps ordering 🔥"
    if query["sort"] == "cheap":
        return "Tasty and easy on the wallet 💸"
    return _pick(["Here are some picks I think you'll love 😋", "How about one of these? 👇"], seed)


def _faq(conn, text, user):
    if ORDER_STATUS_RE.search(text):
        if not user:
            return "Please log in and I can check your latest order. You can also open the **My Orders** page to track it live. 📦"
        latest = order_service.list_orders(conn, user_id=user["id"], limit=1)
        if not latest:
            return "You haven't placed an order yet. Tell me what you're craving and I'll help you pick! 🍔"
        order = latest[0]
        eta = f" It should reach you in about {order['eta_minutes']} minutes." if order["eta_minutes"] else ""
        return f"Your latest order **#TB-{order['id']}** is **{order['status']}**.{eta} Open **My Orders** for the live timeline. 📦"
    if DELIVERY_RE.search(text):
        return (f"Delivery is Rs. {config.DELIVERY_FEE}, and it's **free** on orders above Rs. {config.FREE_DELIVERY_THRESHOLD:,} "
                "(after any discount). Most dishes arrive in 25-45 minutes. 🛵")
    if PROMO_RE.search(text):
        codes = ", ".join(f"**{c}** ({p['label'].lower()})" for c, p in config.PROMO_CODES.items())
        return f"You can use these promo codes at checkout: {codes}. 🎟️"
    if PAYMENT_RE.search(text):
        return "Right now we accept **cash on delivery**. Pay the rider when your food arrives. 💵"
    return None


def chat(conn, message, context=None, user=None):
    """Answer one chat message. Returns the reply, dish suggestions and the context to send back next time."""
    message = (message or "").strip()[:MAX_MESSAGE_LENGTH]
    if not message:
        return {"reply": "Type what you're craving, like **'spicy dinner under 1000'** 🙂", "suggestions": [],
                "quick_replies": QUICK_REPLIES, "context": context or {}, "intent": "empty"}
    text = message.lower()
    seed = len(message)
    name = (user or {}).get("first_name", "")

    def plain(reply, intent, replies=None):
        return {"reply": reply, "suggestions": [], "quick_replies": replies or QUICK_REPLIES, "context": context or {}, "intent": intent}

    if GREETING_RE.search(text) and len(text.split()) <= 4:
        hello = f"Hi {name}! 👋" if name else "Hi there! 👋"
        return plain(f"{hello} I'm your Tasty Bites food guide. Tell me your mood, budget or what you're craving and I'll find the perfect dish.", "greeting")
    if THANKS_RE.search(text):
        return plain("You're welcome! 😊 Anything else I can help you find?", "thanks")
    if BYE_RE.search(text):
        return plain("Enjoy your meal! 🍽️ Come back anytime.", "bye", [])
    if HELP_RE.search(text):
        return plain("I can recommend dishes by **budget**, **spice level**, **vegetarian**, **category** or **group size**, "
                     "check your **order status**, and explain **delivery** and **promo codes**. Try *'something spicy under 800'*.", "help")
    faq = _faq(conn, text, user)
    if faq:
        return plain(faq, "faq")

    query = parse_query(message)
    shown = set((context or {}).get("shown", []))
    if _is_follow_up(query, text, context):
        query = {**parse_query(""), **_merge_follow_up(query, text, context)}
        exclude = shown if re.search(r"\b(more|another|else|other|different|next)\b", text) else set()
    else:
        exclude = set()

    foods = catalog.list_foods(conn, admin=True)  # admin view includes the keywords column used for matching
    profile = _user_profile(conn, user["id"] if user else None)
    pool = _candidates(foods, query, exclude=exclude)
    note, closest_first = "", False
    if not pool and query["budget"]:
        pool = _candidates(foods, query, relax_budget=True, exclude=exclude)
        note = f"I couldn't find anything under Rs. {query['budget']:,} for that, so here are the closest options. "
        pool, closest_first = sorted(pool, key=lambda f: f["price"]), True
    if not pool and exclude:
        pool, note = _candidates(foods, query), "That's everything I have for that. Here are the top ones again. "
    if not pool:
        loosened = {**query, "categories": [], "terms": [], "spice": None, "budget": None}
        pool = _candidates(foods, loosened)
        note = "I couldn't match everything you asked for, but you might like these. "

    combo = _build_combo(pool, query, profile) if query["people"] and query["people"] >= 3 else []
    if combo:
        picks = [_slim(f, f"{q} x for {query['people']} people", q) for f, q in combo]
        total = sum(f["price"] * q for f, q in combo)
        reply = f"{_intro(query, len(picks), seed)} Estimated total: **Rs. {int(total):,}**."
    else:
        ranked = pool[:RESULT_LIMIT] if closest_first else _rank(pool, query, profile)
        picks = [_slim(f, _reason(f, query, profile)) for f in ranked]
        reply = (note + "Take a look 👇") if note else _intro(query, len(picks), seed)
        total = None

    return {
        "reply": reply, "suggestions": picks, "intent": "recommend",
        "quick_replies": ["Show me more", "Cheaper options", "Something spicy", "Vegetarian options"],
        "combo_total": int(total) if combo else None,
        "context": {"filters": {k: query[k] for k in ("budget", "categories", "terms", "veg", "spice", "sort", "people", "new")},
                    "shown": sorted(shown | {p["id"] for p in picks}), "prices": [p["price"] for p in picks]},
    }
