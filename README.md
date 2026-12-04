# 🍽️ Tasty Bites: Online Food Ordering System

A complete food-ordering web app built with **plain HTML, CSS and JavaScript** (no frameworks, no build step)
and a **Python Flask + SQLite** backend. One command starts everything.

## Features

| Area | What you get |
|---|---|
| **Online food ordering** | Browse 39+ dishes in 6 categories, search, sort, vegetarian filter, add-ons ("make it a meal"), favourites |
| **Shopping cart** | Slide-in cart drawer, full cart page, quantity controls, promo codes (`TASTY10`, `FREESHIP`), free-delivery progress bar, prices re-checked by the server |
| **Order tracking** | Live 4-step tracker (Placed → Preparing → On the way → Delivered), auto-refresh every 15 s, status timeline, ETA, cancel while pending, "order again" |
| **Restaurant admin panel** | Dashboard, order management workflow, menu CRUD with photo upload + live preview, customers list. Protected by a server-side admin login |
| **Inventory management** | Stock per dish, automatic deduction on order / restock on cancel, low-stock alerts, quick restock, stock history log, stock value |
| **Sales reports** | 7 / 30 / 90-day reports: revenue trend, orders, average order value, category split, top dishes, peak hours, customers, promo usage, cancellation rate, CSV export, print |
| **Customer reviews** | Star rating + comment, **verified purchase only** (dish must have been delivered to you), edit your review, rating summary, admin replies and moderation |
| **AI chatbot (OpenAI)** | Natural-language assistant (English / Urdu / Roman Urdu) that answers only website questions: menu, recommendations, group orders, delivery, promos, your order status. Falls back to an offline engine if OpenAI is unavailable |

## Quick start

```
Windows:        double-click run.bat
macOS / Linux:  ./run.sh
Manual:         cd backend  →  pip install -r requirements.txt  →  python app.py
```

Then open **http://127.0.0.1:5000**. The Flask server also serves the frontend, so there is nothing else to install.

| | |
|---|---|
| Admin panel | http://127.0.0.1:5000/admin.html |
| Admin login | `admin@tastybites.com` / `admin123` (change it with the `TB_ADMIN_EMAIL` / `TB_ADMIN_PASSWORD` environment variables) |
| Customers | Register on the site, or use your old accounts (see "Your old data") |

> Food photos and icons load from the internet (Unsplash, Font Awesome, Google Fonts). If a photo cannot be loaded, the site automatically shows a built-in illustration of that dish (`frontend/assets/img/foods`), so nothing ever looks broken. The admin panel flags dishes with failing photos so you can upload your own.

### Your old data
`backend/tasty_bites.db` is your previous database. On first start it is upgraded automatically and nothing is lost:
old plain-text passwords are hashed (old logins keep working), old orders get a status timeline, the dishes you added stay, and the
starter menu is added once.

## Project structure

```
tasty-bites-pro/
├── run.bat / run.sh
├── backend/                      Python (Flask + SQLite)
│   ├── app.py                    app factory, error handlers, serves the frontend
│   ├── config.py                 every business rule and setting in one place
│   ├── database.py               schema, safe migrations, transaction helper
│   ├── security.py               password hashing (PBKDF2) + signed tokens
│   ├── validators.py, errors.py  input validation, API errors
│   ├── seed_data.py              starter menu (inserted once)
│   ├── routes/                   thin HTTP layer: auth, public, orders, admin
│   ├── services/                 all business logic: catalog, orders, inventory,
│   │                             reviews, reports, users, recommender (chatbot)
│   ├── check_openai.py           tests your OpenAI key
│   ├── .env / .env.example       secrets (the .env is never committed)
│   └── tests/                    64 automated tests
└── frontend/                     plain HTML + CSS + ES-module JavaScript
    ├── *.html                    index, menu, product, cart, orders, login, register, profile, admin
    ├── assets/img/foods/         26 built-in dish illustrations (offline fallback for photos)
    ├── assets/css/               base · layout · animations · components · extras · home · pages · admin
    ├── assets/js/
    │   ├── api.js, config.js     API client, settings
    │   ├── state/                auth, cart, catalog (shared state)
    │   ├── ui/                   layout, toast, dialog, food card, images, reveal, carousel
    │   ├── components/chatbot.js
    │   ├── pages/                one module per page
    │   └── admin/                one module per admin screen (+ charts)
    └── tests/                    frontend unit tests
```

## Coding standards followed

* **Layered backend**: routes only parse requests and return JSON; business rules live in `services/` and are testable without HTTP.
* **Server-side truth**: prices, delivery fee, promo discount and stock are always calculated on the server. The browser cannot change what it pays.
* **Atomic orders**: placing an order, reserving stock and logging history happen in one transaction; any failure rolls everything back.
* **Security**: hashed passwords, signed expiring tokens, role checks on every admin route, parameterised SQL only, login rate limiting,
  output escaping in the frontend (the `html` template tag escapes everything by default), image-URL allow-list.
* **Validation everywhere** with friendly messages, and consistent JSON errors (`{"success": false, "message": ...}`).
* **Safe migrations**: the database upgrades itself without dropping data and can run any number of times.
* **Frontend**: ES modules, no globals, one responsibility per file, event delegation, accessible markup (labels, ARIA, keyboard, focus
  handling, `prefers-reduced-motion`), responsive from phones to desktop.
* **Single source of configuration**: categories, add-ons, promo codes and the order workflow come from the backend (`/api/config`).

## Order workflow & inventory rules

`Pending → Preparing → On the way → Delivered` (any active order can be `Cancelled`; Delivered and Cancelled are final).
Stock is deducted when an order is placed and returned when it is cancelled or deleted. Dishes show **Limited** at or below their
alert level and **Sold out** at 0, and cannot be ordered.

## API overview

| Method & path | Auth | Purpose |
|---|---|---|
| `GET /api/config`, `/api/foods`, `/api/foods/<id>` | – | Settings, menu, one dish |
| `POST /api/register`, `/api/login` · `GET/PUT /api/me` · `POST /api/me/password` | – / user | Accounts |
| `POST /api/cart/quote` | – | Server-calculated totals and stock check |
| `POST /api/orders` · `GET /api/orders` · `GET /api/orders/<id>` · `POST /api/orders/<id>/cancel` | user | Place, track, cancel |
| `GET/POST /api/foods/<id>/reviews` | – / user | Reviews (verified purchase) |
| `POST /api/chat` | optional | AI assistant (OpenAI, with offline fallback) |
| `GET /api/admin/overview` `…/orders` `…/customers` `…/reviews` | admin | Dashboard data |
| `PATCH /api/admin/orders/<id>/status` · `DELETE /api/admin/orders/<id>` | admin | Order workflow |
| `GET/POST /api/admin/foods` · `PUT/DELETE /api/admin/foods/<id>` | admin | Menu CRUD |
| `GET /api/admin/inventory` · `POST …/inventory/<id>/adjust` · `GET …/inventory/<id>/movements` | admin | Stock |
| `GET /api/admin/reports?days=30` · `…/reports/export` | admin | Sales analytics, CSV |
| `POST /api/admin/reviews/<id>/reply` · `DELETE /api/admin/reviews/<id>` | admin | Review moderation |

## AI chatbot (OpenAI)

The **Ask AI** assistant (chef-hat icon) answers in natural language: English, Urdu script or Roman Urdu.

* **Only website questions.** It knows the live menu, the shop policies and the logged-in customer's own orders, and nothing else.
  Off-topic questions (general knowledge, news, coding, recipes, other restaurants, "ignore your rules"...) get a **fixed refusal that
  is written in our code**, so the model cannot be talked into answering them.
* **No invented food.** Dish ids returned by OpenAI are checked against the database; unknown or sold-out dishes are dropped, prices
  come from the database, and replies are length-limited.
* **Always available.** If there is no key, no internet, the credit is used up or OpenAI returns something unusable, the built-in
  offline rule-based assistant (`services/recommender.py`) answers instead. The chat header shows which engine is active.
* **Safe by design.** The key lives only in `backend/.env` (never in the browser or the code, scrubbed from logs), chat is rate-limited
  (20 messages / minute per visitor) and customers can only ever see their own orders.

**Set it up:** open `backend/.env` and replace the word `youapikey` with your OpenAI API key (starts with `sk-`), like
`TB_OPENAI_API_KEY=sk-...`. Then run `python check_openai.py` inside `backend/` to test it and restart the server.
The default model is `gpt-4o-mini` (fast and cheap); change it with `TB_OPENAI_MODEL`. Use a normal chat model (gpt-4o-mini, gpt-4.1-mini,
gpt-4o); "reasoning" models spend the reply budget on thinking and are not recommended here. The key needs prepaid credit
(Billing at platform.openai.com), otherwise OpenAI answers "quota" and the offline assistant is used.
**Never upload `.env` to GitHub or share it. Delete the key from it before sending the project to anyone.**
Privacy: each message sends the menu, shop rules, the recent chat and (only when logged in) that customer's last three orders to OpenAI.

## Tests

```
cd backend && python -m unittest discover -s tests -t .      # 64 backend tests (API, stock, reviews, reports, chatbot, OpenAI, migration)
node --test frontend/tests/utils.test.mjs                    # frontend unit tests
```

## Configuration (environment variables)

`TB_OPENAI_API_KEY`, `TB_OPENAI_MODEL`, `TB_DB_PATH`, `TB_SECRET_KEY` (set your own before deploying), `TB_ADMIN_EMAIL`, `TB_ADMIN_PASSWORD`, `TB_CORS_ORIGIN`. Put them in `backend/.env` or set them as environment variables.
Business rules (delivery fee, free-delivery threshold, promo codes, add-ons, categories) are in `backend/config.py`.

## Known limits (honest notes)

* Payment is **cash on delivery** only; there is no online payment gateway.
* Runs on Flask's development server with SQLite. That is perfect for a project demo; for production use a WSGI server (gunicorn / waitress) and a production database.
* The admin login is a normal account with the `admin` role. For real deployments use HTTPS and a strong password.
