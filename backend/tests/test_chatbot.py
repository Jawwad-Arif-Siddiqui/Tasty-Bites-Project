"""Chatbot tests: language understanding and the recommendations that come back."""
import unittest

from services import recommender
from tests.helpers import ApiTestCase


class ParseQueryTests(unittest.TestCase):
    def test_budget_formats(self):
        parse = recommender.parse_query
        self.assertEqual(parse("something under 500")["budget"], 500)
        self.assertEqual(parse("below Rs. 1,200")["budget"], 1200)
        self.assertEqual(parse("I have 800 rupees")["budget"], 800)
        self.assertEqual(parse("budget of 1.5k")["budget"], 1500)
        self.assertEqual(parse("pizza please")["budget"], None)

    def test_categories_and_filters(self):
        q = recommender.parse_query("I want a spicy vegetarian dessert")
        self.assertEqual((q["categories"], q["veg"], q["spice"]), (["Sweets"], True, "hot"))
        self.assertEqual(recommender.parse_query("a mild chicken karahi")["spice"], "mild")
        self.assertIn("Fast Food", recommender.parse_query("big juicy burger")["categories"])
        self.assertFalse(recommender.parse_query("non veg please")["veg"])

    def test_people_and_mood(self):
        self.assertEqual(recommender.parse_query("dinner for 6 people")["people"], 6)
        self.assertEqual(recommender.parse_query("family dinner")["people"], 4)
        self.assertIn("comfort", recommender.parse_query("rainy day comfort food")["terms"])


class ChatApiTests(ApiTestCase):
    def chat(self, message, context=None, token=None):
        res = self.call("post", "/api/chat", token, json={"message": message, "context": context})
        self.assertEqual(res.status_code, 200, res.get_json())
        return res.get_json()

    def prices(self, data):
        return [s["price"] for s in data["suggestions"]]

    def test_greeting_and_help(self):
        self.assertEqual(self.chat("hello")["intent"], "greeting")
        self.assertEqual(self.chat("Salam")["intent"], "greeting")
        self.assertEqual(self.chat("what can you do?")["intent"], "help")
        self.assertEqual(self.chat("thanks!")["intent"], "thanks")
        self.assertEqual(self.chat("")["intent"], "empty")

    def test_budget_is_respected(self):
        data = self.chat("something to eat under 500")
        self.assertTrue(data["suggestions"])
        self.assertTrue(all(p <= 500 for p in self.prices(data)), self.prices(data))

    def test_spicy_and_vegetarian_and_category(self):
        spicy = self.chat("I want something spicy")
        self.assertTrue(all(s["spice_level"] >= 2 for s in spicy["suggestions"]))
        veg = self.chat("vegetarian options")
        self.assertTrue(veg["suggestions"] and all(s["is_veg"] for s in veg["suggestions"]))
        sweets = self.chat("I need a dessert")
        self.assertTrue(all(s["category"] == "Sweets" for s in sweets["suggestions"]))
        drinks = self.chat("cold drinks please")
        self.assertTrue(all(s["category"] == "Drinks" for s in drinks["suggestions"]))

    def test_specific_dish_search(self):
        data = self.chat("do you have biryani?")
        self.assertEqual(data["suggestions"][0]["name"], "Chicken Biryani (Full)")
        self.assertEqual(self.chat("I want a burger")["suggestions"][0]["category"], "Fast Food")

    def test_sold_out_items_are_never_suggested(self):
        admin = self.admin_token()
        biryani = self.food("Chicken Biryani (Full)")["id"]
        self.post(f"/api/admin/inventory/{biryani}/adjust", {"set_to": 0}, admin)
        names = [s["name"] for s in self.chat("biryani")["suggestions"]]
        self.assertNotIn("Chicken Biryani (Full)", names)

    def test_group_order_builds_a_combo(self):
        data = self.chat("dinner for 6 people")
        self.assertIsNotNone(data["combo_total"])
        self.assertTrue(all("quantity" in s for s in data["suggestions"]))
        self.assertGreaterEqual(sum(s["quantity"] for s in data["suggestions"]), 3)
        self.assertIn("Rs.", data["reply"])

    def test_follow_ups(self):
        first = self.chat("show me some burgers")
        ids = {s["id"] for s in first["suggestions"]}
        more = self.chat("show me more", first["context"])
        self.assertTrue(more["suggestions"])
        self.assertFalse(ids & {s["id"] for s in more["suggestions"]})  # different dishes this time
        self.assertTrue(all(s["category"] == "Fast Food" for s in more["suggestions"]))
        cheaper = self.chat("cheaper options", first["context"])
        self.assertLess(max(self.prices(cheaper)), max(self.prices(first)))

    def test_impossible_budget_falls_back_gracefully(self):
        data = self.chat("pizza under 100")
        self.assertTrue(data["suggestions"])
        self.assertIn("closest", data["reply"])

    def test_faqs(self):
        self.assertIn("100", self.chat("how much is delivery?")["reply"])
        self.assertIn("TASTY10", self.chat("any promo codes?")["reply"])
        self.assertIn("cash", self.chat("what payment methods?")["reply"].lower())

    def test_order_status_needs_login_then_reports_it(self):
        self.assertIn("log in", self.chat("where is my order?")["reply"].lower())
        token, _ = self.register()
        self.assertIn("haven't placed", self.chat("track my order", token=token)["reply"])
        tikka = self.food("Chicken Tikka (Leg)")["id"]
        oid = self.order(token, [{"food_id": tikka, "quantity": 1}]).get_json()["order"]["id"]
        self.assertIn(f"#TB-{oid}", self.chat("where is my order", token=token)["reply"])

    def test_history_personalises_results(self):
        token, _ = self.register()
        karahi = self.food("Chicken Karahi (Half)")["id"]
        self.order(token, [{"food_id": karahi, "quantity": 3}])
        data = self.chat("surprise me", token=token)
        self.assertTrue(data["suggestions"])
        self.assertTrue(any("Desi" in s["reason"] or s["category"] == "Desi" for s in data["suggestions"]))

    def test_overlong_message_is_trimmed(self):
        self.assertEqual(self.chat("pizza " * 500)["intent"], "recommend")


if __name__ == "__main__":
    unittest.main()
