"""API tests: accounts, menu, cart pricing, orders, stock, reviews, admin and reports."""
import sqlite3
import unittest

import config
import database
import security
from tests.helpers import ApiTestCase


class AccountTests(ApiTestCase):
    def test_register_login_and_profile(self):
        token, user = self.register()
        self.assertEqual(user["role"], "customer")
        self.assertEqual(self.get("/api/me", token).get_json()["user"]["email"], "ali@example.com")
        login = self.post("/api/login", {"email": "ALI@example.com", "password": "secret1"})
        self.assertEqual(login.status_code, 200)

        res = self.put("/api/me", {"first_name": "Ali", "last_name": "Raza", "phone": "03001234567", "address": "Clifton"}, token)
        self.assertEqual(res.get_json()["user"]["last_name"], "Raza")

    def test_validation_and_duplicates(self):
        self.register()
        self.assertEqual(self.post("/api/register", {"first_name": "X", "email": "ali@example.com", "password": "secret1"}).status_code, 409)
        self.assertEqual(self.post("/api/register", {"first_name": "X", "email": "bad-email", "password": "secret1"}).status_code, 400)
        self.assertEqual(self.post("/api/register", {"first_name": "X", "email": "x@y.com", "password": "123"}).status_code, 400)
        self.assertEqual(self.post("/api/login", {"email": "ali@example.com", "password": "wrong"}).status_code, 401)

    def test_password_is_hashed_and_changeable(self):
        token, _ = self.register()
        stored = sqlite3.connect(self.db_path).execute("SELECT password FROM users WHERE email = 'ali@example.com'").fetchone()[0]
        self.assertTrue(security.is_hashed(stored))
        self.assertEqual(self.post("/api/me/password", {"current_password": "nope", "new_password": "newpass1"}, token).status_code, 400)
        self.assertEqual(self.post("/api/me/password", {"current_password": "secret1", "new_password": "newpass1"}, token).status_code, 200)
        self.assertEqual(self.post("/api/login", {"email": "ali@example.com", "password": "newpass1"}).status_code, 200)

    def test_login_rate_limit(self):
        codes = [self.post("/api/login", {"email": "a@b.com", "password": "x"}).status_code for _ in range(12)]
        self.assertEqual(codes[-1], 429)

    def test_protected_routes(self):
        self.assertEqual(self.get("/api/me").status_code, 401)
        self.assertEqual(self.get("/api/orders").status_code, 401)
        self.assertEqual(self.get("/api/admin/orders").status_code, 401)
        token, _ = self.register()
        self.assertEqual(self.get("/api/admin/orders", token).status_code, 403)
        self.assertEqual(self.get("/api/me", "garbage.token").status_code, 401)


class MenuTests(ApiTestCase):
    def test_menu_filters_and_search(self):
        foods = self.foods()
        self.assertEqual(len(foods), 39)
        self.assertEqual({f["category"] for f in foods}, set(config.CATEGORY_NAMES))
        bbq = self.get("/api/foods?category=BBQ").get_json()["foods"]
        self.assertTrue(bbq and all(f["category"] == "BBQ" for f in bbq))
        self.assertTrue(all(f["is_veg"] for f in self.get("/api/foods?veg=1").get_json()["foods"]))
        found = self.get("/api/foods?q=biryani").get_json()["foods"]
        self.assertEqual(found[0]["name"], "Chicken Biryani (Full)")
        prices = [f["price"] for f in self.get("/api/foods?sort=price_asc").get_json()["foods"]]
        self.assertEqual(prices, sorted(prices))
        self.assertEqual(self.get("/api/foods?q=%25").get_json()["foods"], [])  # LIKE wildcards are escaped

    def test_public_menu_hides_stock_numbers(self):
        food = self.food("Mighty Zinger Burger")
        self.assertNotIn("stock", food)
        self.assertIsNone(food["stock_left"])
        low = self.food("New York Cheese Cake")
        self.assertEqual((low["status"], low["stock_left"]), ("Limited", 3))

    def test_config_endpoint(self):
        data = self.get("/api/config").get_json()
        self.assertEqual(len(data["categories"]), 6)
        self.assertEqual(data["delivery"]["free_over"], config.FREE_DELIVERY_THRESHOLD)

    def test_unknown_item_and_route(self):
        self.assertEqual(self.get("/api/foods/9999").status_code, 404)
        self.assertEqual(self.get("/api/nope").status_code, 404)
        self.assertEqual(self.get("/").status_code, 200)


class CartAndOrderTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.token, self.user = self.register()
        self.admin = self.admin_token()
        self.zinger = self.food("Mighty Zinger Burger")  # Rs. 650
        self.tikka = self.food("Chicken Tikka (Leg)")  # Rs. 320

    def quote(self, items, promo=""):
        return self.post("/api/cart/quote", {"items": items, "promo_code": promo})

    def test_quote_delivery_fee_and_free_delivery(self):
        small = self.quote([{"food_id": self.tikka["id"], "quantity": 1}]).get_json()["quote"]
        self.assertEqual((small["subtotal"], small["delivery_fee"], small["total"]), (320, 100, 420))
        big = self.quote([{"food_id": self.zinger["id"], "quantity": 3}]).get_json()["quote"]
        self.assertEqual((big["subtotal"], big["delivery_fee"], big["total"]), (1950, 0, 1950))

    def test_addons_are_priced_on_the_server(self):
        q = self.quote([{"food_id": self.zinger["id"], "quantity": 1, "addons": ["fries", "drink"]}]).get_json()["quote"]
        self.assertEqual(q["lines"][0]["unit_price"], 900)
        self.assertIn("w/ Large Fries, Cold Drink", q["lines"][0]["name"])
        self.assertEqual(self.quote([{"food_id": self.zinger["id"], "quantity": 1, "addons": ["hacked"]}]).status_code, 400)

    def test_promo_codes(self):
        item = [{"food_id": self.zinger["id"], "quantity": 2}]  # 1300
        q = self.quote(item, "tasty10").get_json()["quote"]
        self.assertEqual((q["discount"], q["delivery_fee"], q["total"]), (130, 100, 1270))
        free = self.quote(item, "FREESHIP").get_json()["quote"]
        self.assertEqual((free["delivery_fee"], free["total"]), (0, 1300))
        self.assertEqual(self.quote(item, "FAKE").status_code, 400)

    def test_quote_rejects_bad_carts(self):
        self.assertEqual(self.quote([]).status_code, 400)
        self.assertEqual(self.quote([{"food_id": 9999, "quantity": 1}]).status_code, 409)
        self.assertEqual(self.quote([{"food_id": self.zinger["id"], "quantity": 0}]).status_code, 400)
        self.assertEqual(self.quote([{"food_id": self.zinger["id"], "quantity": 99}]).status_code, 400)

    def test_place_order_reserves_stock_and_ignores_client_prices(self):
        res = self.order(self.token, [{"food_id": self.tikka["id"], "quantity": 2, "price": 1}], total=1)
        self.assertEqual(res.status_code, 201, res.get_json())
        order = res.get_json()["order"]
        self.assertEqual((order["status"], order["total"], order["subtotal"]), ("Pending", 740, 640))
        self.assertEqual([h["status"] for h in order["history"]], ["Pending"])
        inv = {i["id"]: i for i in self.get("/api/admin/inventory", self.admin).get_json()["items"]}
        self.assertEqual(inv[self.tikka["id"]]["stock"], 68)
        self.assertEqual(self.get("/api/me", self.token).get_json()["user"]["address"], "House 12, Block 5, Clifton, Karachi")

    def test_order_validation(self):
        items = [{"food_id": self.tikka["id"], "quantity": 1}]
        self.assertEqual(self.post("/api/orders", {"items": items, "address": "short", "phone": "0300 1234567"}, self.token).status_code, 400)
        self.assertEqual(self.post("/api/orders", {"items": items, "address": "A long enough address", "phone": ""}, self.token).status_code, 400)
        self.assertEqual(self.post("/api/orders", {"items": items}).status_code, 401)

    def test_stock_limits_and_atomic_failure(self):
        cake = self.food("New York Cheese Cake")  # only 3 left
        self.assertEqual(self.order(self.token, [{"food_id": cake["id"], "quantity": 4}]).status_code, 409)
        # one good line + one impossible line must not leave a partial order or lost stock
        bad = self.order(self.token, [{"food_id": self.tikka["id"], "quantity": 1}, {"food_id": cake["id"], "quantity": 4}])
        self.assertEqual(bad.status_code, 409)
        self.assertEqual(self.get("/api/orders", self.token).get_json()["orders"], [])
        inv = {i["id"]: i for i in self.get("/api/admin/inventory", self.admin).get_json()["items"]}
        self.assertEqual(inv[self.tikka["id"]]["stock"], 70)
        self.assertEqual(self.order(self.token, [{"food_id": cake["id"], "quantity": 3}]).status_code, 201)
        self.assertEqual(self.food("New York Cheese Cake")["status"], "Sold Out")
        self.assertEqual(self.order(self.token, [{"food_id": cake["id"], "quantity": 1}]).status_code, 409)

    def test_status_workflow_and_cancel_restocks(self):
        order = self.order(self.token, [{"food_id": self.zinger["id"], "quantity": 5}]).get_json()["order"]
        oid = order["id"]
        stock = lambda: {i["id"]: i for i in self.get("/api/admin/inventory", self.admin).get_json()["items"]}[self.zinger["id"]]["stock"]
        self.assertEqual(stock(), 55)
        self.assertEqual(self.patch(f"/api/admin/orders/{oid}/status", {"status": "Delivered"}, self.admin).status_code, 409)  # cannot skip steps
        self.assertEqual(self.patch(f"/api/admin/orders/{oid}/status", {"status": "Preparing"}, self.admin).status_code, 200)
        self.assertEqual(self.post(f"/api/orders/{oid}/cancel", token=self.token).status_code, 409)  # too late for the customer
        self.assertEqual(self.patch(f"/api/admin/orders/{oid}/status", {"status": "Cancelled"}, self.admin).status_code, 200)
        self.assertEqual(stock(), 60)
        self.assertEqual(self.patch(f"/api/admin/orders/{oid}/status", {"status": "Preparing"}, self.admin).status_code, 409)  # final
        history = self.get(f"/api/orders/{oid}", self.token).get_json()["order"]["history"]
        self.assertEqual([h["status"] for h in history], ["Pending", "Preparing", "Cancelled"])

    def test_customer_can_cancel_pending_and_only_own_orders(self):
        oid = self.order(self.token, [{"food_id": self.tikka["id"], "quantity": 1}]).get_json()["order"]["id"]
        other, _ = self.register("other@example.com")
        self.assertEqual(self.get(f"/api/orders/{oid}", other).status_code, 404)
        self.assertEqual(self.post(f"/api/orders/{oid}/cancel", token=other).status_code, 404)
        res = self.post(f"/api/orders/{oid}/cancel", token=self.token)
        self.assertEqual(res.get_json()["order"]["status"], "Cancelled")

    def test_admin_delete_active_order_restocks(self):
        oid = self.order(self.token, [{"food_id": self.tikka["id"], "quantity": 4}]).get_json()["order"]["id"]
        self.assertEqual(self.delete(f"/api/admin/orders/{oid}", self.admin).status_code, 200)
        inv = {i["id"]: i for i in self.get("/api/admin/inventory", self.admin).get_json()["items"]}
        self.assertEqual(inv[self.tikka["id"]]["stock"], 70)
        self.assertEqual(self.get("/api/admin/orders", self.admin).get_json()["orders"], [])


class ReviewTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.token, _ = self.register()
        self.admin = self.admin_token()
        self.food_id = self.food("Chicken Tikka (Leg)")["id"]

    def delivered_order(self):
        oid = self.order(self.token, [{"food_id": self.food_id, "quantity": 1}]).get_json()["order"]["id"]
        self.deliver(oid, self.admin)
        return oid

    def test_review_requires_delivery(self):
        url = f"/api/foods/{self.food_id}/reviews"
        self.assertFalse(self.get(url, self.token).get_json()["can_review"])
        self.assertEqual(self.post(url, {"rating": 5, "comment": "great"}, self.token).status_code, 403)
        self.assertEqual(self.post(url, {"rating": 5}).status_code, 401)

    def test_review_lifecycle(self):
        self.delivered_order()
        url = f"/api/foods/{self.food_id}/reviews"
        self.assertTrue(self.get(url, self.token).get_json()["can_review"])
        self.assertEqual(self.post(url, {"rating": 9}, self.token).status_code, 400)
        data = self.post(url, {"rating": 4, "comment": "Tasty and hot"}, self.token).get_json()
        self.assertEqual((data["count"], data["average"], data["my_review"]["comment"]), (1, 4.0, "Tasty and hot"))
        data = self.post(url, {"rating": 5, "comment": "Even better today"}, self.token).get_json()  # edits, does not duplicate
        self.assertEqual((data["count"], data["average"]), (1, 5.0))
        self.assertEqual(self.food("Chicken Tikka (Leg)")["rating"], 5.0)
        self.assertEqual(data["reviews"][0]["author"], "Ali K.")

        rid = data["reviews"][0]["id"]
        self.assertEqual(self.post(f"/api/admin/reviews/{rid}/reply", {"reply": "Thank you!"}, self.admin).status_code, 200)
        self.assertEqual(self.get(url).get_json()["reviews"][0]["admin_reply"], "Thank you!")
        self.assertEqual(len(self.get("/api/admin/reviews", self.admin).get_json()["reviews"]), 1)
        self.assertEqual(self.delete(f"/api/admin/reviews/{rid}", self.admin).status_code, 200)
        self.assertEqual(self.get(url).get_json()["count"], 0)

    def test_order_marks_reviewed_items(self):
        oid = self.delivered_order()
        item = self.get(f"/api/orders/{oid}", self.token).get_json()["order"]["items"][0]
        self.assertFalse(item["reviewed"])
        self.post(f"/api/foods/{self.food_id}/reviews", {"rating": 5}, self.token)
        item = self.get(f"/api/orders/{oid}", self.token).get_json()["order"]["items"][0]
        self.assertTrue(item["reviewed"])


class AdminTests(ApiTestCase):
    def setUp(self):
        super().setUp()
        self.admin = self.admin_token()

    def payload(self, **over):
        return {"name": "Test Wrap", "category": "Fast Food", "price": 480, "restaurant": "Wrap Hub", "tag": "New",
                "description": "A test wrap", "stock": 12, "low_stock_threshold": 5, **over}

    def test_menu_crud(self):
        res = self.post("/api/admin/foods", self.payload(), self.admin)
        self.assertEqual(res.status_code, 201, res.get_json())
        food = res.get_json()["food"]
        self.assertEqual((food["stock"], food["status"]), (12, "Available"))
        self.assertEqual(self.food("Test Wrap")["restaurant"], "Wrap Hub")

        res = self.put(f"/api/admin/foods/{food['id']}", self.payload(price=520, stock=4), self.admin)
        self.assertEqual((res.get_json()["food"]["price"], res.get_json()["food"]["status"]), (520, "Limited"))
        self.assertEqual(self.delete(f"/api/admin/foods/{food['id']}", self.admin).status_code, 200)
        self.assertEqual(self.get(f"/api/foods/{food['id']}").status_code, 404)

    def test_menu_validation(self):
        for bad in ({"name": ""}, {"price": -5}, {"price": "abc"}, {"category": "Pasta"}):
            res = self.post("/api/admin/foods", self.payload(**bad), self.admin)
            self.assertEqual(res.status_code, 400, bad)

    def test_inventory_adjustments(self):
        item = self.food("Mighty Zinger Burger")
        url = f"/api/admin/inventory/{item['id']}/adjust"
        self.assertEqual(self.post(url, {"delta": 25, "note": "Morning delivery"}, self.admin).status_code, 200)
        self.assertEqual(self.post(url, {"delta": -1000}, self.admin).status_code, 409)  # never negative
        self.post(url, {"set_to": 3}, self.admin)
        self.assertEqual(self.food("Mighty Zinger Burger")["status"], "Limited")
        self.post(url, {"threshold": 2}, self.admin)
        self.assertEqual(self.food("Mighty Zinger Burger")["status"], "Available")
        self.post(url, {"set_to": 0}, self.admin)
        self.assertEqual(self.food("Mighty Zinger Burger")["status"], "Sold Out")
        log = self.get(f"{url.rsplit('/', 1)[0]}/movements", self.admin).get_json()["movements"]
        self.assertEqual([m["change"] for m in log][:2], [-3, -82])  # set to 3 from 85, then to 0
        self.assertEqual(self.post(url, {}, self.admin).status_code, 400)

    def test_inventory_summary(self):
        s = self.get("/api/admin/inventory", self.admin).get_json()["summary"]
        self.assertEqual(s["total_items"], 39)
        self.assertGreaterEqual(s["low_stock"], 2)  # the seed data includes a couple of low-stock dishes

    def test_customers_and_overview(self):
        token, _ = self.register()
        tikka = self.food("Chicken Tikka (Leg)")["id"]
        self.order(token, [{"food_id": tikka, "quantity": 2}])
        customers = self.get("/api/admin/customers", self.admin).get_json()["customers"]
        self.assertEqual((customers[0]["email"], customers[0]["orders"], customers[0]["spent"]), ("ali@example.com", 1, 740))
        data = self.get("/api/admin/overview", self.admin).get_json()
        self.assertEqual(data["counts"]["Pending"], 1)
        self.assertEqual(data["today"]["orders"], 1)
        self.assertEqual(len(data["recent_orders"]), 1)


class ReportTests(ApiTestCase):
    def test_sales_report_numbers(self):
        token, _ = self.register()
        admin = self.admin_token()
        zinger, tikka = self.food("Mighty Zinger Burger")["id"], self.food("Chicken Tikka (Leg)")["id"]
        self.order(token, [{"food_id": zinger, "quantity": 2}], promo_code="TASTY10")   # 1300 - 130 + 100 = 1270
        self.order(token, [{"food_id": tikka, "quantity": 1}])                          # 320 + 100 = 420
        cancelled = self.order(token, [{"food_id": tikka, "quantity": 1}]).get_json()["order"]["id"]
        self.post(f"/api/orders/{cancelled}/cancel", token=token)

        report = self.get("/api/admin/reports?days=7", admin).get_json()["report"]
        t = report["totals"]
        self.assertEqual((t["orders"], t["revenue"], t["items_sold"], t["cancelled"]), (2, 1690, 3, 1))
        self.assertEqual((t["aov"], t["discounts"], t["customers"], t["new_customers"]), (845, 130, 1, 1))
        self.assertEqual(t["cancel_rate"], 33.3)
        self.assertEqual(len(report["daily"]), 7)
        self.assertEqual(report["daily"][-1]["revenue"], 1690)
        self.assertEqual(report["by_category"][0]["category"], "Fast Food")
        self.assertEqual(report["top_items"][0]["name"], "Mighty Zinger Burger")
        self.assertEqual(report["promos"], [{"code": "TASTY10", "uses": 1, "discount": 130.0}])
        self.assertEqual(report["status"]["Cancelled"], 1)
        self.assertEqual(sum(h["orders"] for h in report["by_hour"]), 2)

        csv_res = self.get("/api/admin/reports/export?days=7", admin)
        self.assertEqual(csv_res.mimetype, "text/csv")
        self.assertEqual(csv_res.get_data(as_text=True).count("\n"), 4)  # header + 3 item lines
        self.assertEqual(self.get("/api/admin/reports?days=0", admin).status_code, 400)

    def test_empty_report(self):
        report = self.get("/api/admin/reports?days=30", self.admin_token()).get_json()["report"]
        self.assertEqual((report["totals"]["orders"], report["totals"]["aov"], report["totals"]["revenue_change"]), (0, 0, None))
        self.assertEqual(len(report["daily"]), 30)


class MigrationTests(unittest.TestCase):
    def test_old_database_is_upgraded_without_losing_data(self):
        import os, tempfile
        fd, path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        old = sqlite3.connect(path)
        old.executescript("""
            CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, first_name TEXT, last_name TEXT, email TEXT UNIQUE, password TEXT, address TEXT, role TEXT DEFAULT 'customer');
            CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, total_amount REAL, delivery_address TEXT, status TEXT DEFAULT 'Pending', order_date TEXT DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, product_name TEXT, price REAL, quantity INTEGER);
            CREATE TABLE food_items (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, image_url TEXT, status TEXT DEFAULT 'Available');
            INSERT INTO users (first_name, last_name, email, password) VALUES ('Old', 'User', 'old@example.com', 'plainpass');
            INSERT INTO food_items (name, category, price, status) VALUES ('Mighty Zinger Burger', 'Fast Food', 650, 'Limited');
            INSERT INTO orders (user_id, total_amount, delivery_address, status) VALUES (1, 650, 'Somewhere in Karachi', 'Delivered');
            INSERT INTO order_items (order_id, product_name, price, quantity) VALUES (1, 'Mighty Zinger Burger', 650, 1);
        """)
        old.commit()
        old.close()

        conn = database.connect(path)
        database.init_db(conn)
        database.init_db(conn)  # running twice must be harmless
        self.assertTrue(security.is_hashed(conn.execute("SELECT password FROM users WHERE email = 'old@example.com'").fetchone()[0]))
        self.assertTrue(security.verify_password("plainpass", conn.execute("SELECT password FROM users WHERE id = 1").fetchone()[0]))
        self.assertEqual(conn.execute("SELECT stock, status FROM food_items WHERE name = 'Mighty Zinger Burger'").fetchone()[:], (config.DEFAULT_LOW_STOCK, "Limited"))
        self.assertEqual(conn.execute("SELECT food_id FROM order_items").fetchone()[0], 1)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM order_status_history").fetchone()[0], 1)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM food_items").fetchone()[0], 39)  # the starter menu was added once
        conn.close()
        os.unlink(path)


if __name__ == "__main__":
    unittest.main()
