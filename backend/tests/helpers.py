"""Shared test fixtures: a throw-away app + database and small request helpers."""
import os
import tempfile
import unittest

import config
from app import create_app
from routes import public
from routes.helpers import login_limiter


class ApiTestCase(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        self.app = create_app({"DB_PATH": self.db_path, "TESTING": True})
        self.client = self.app.test_client()
        login_limiter.reset()
        public.chat_limiter.reset()
        self._saved_ai = (config.OPENAI_API_KEY, config.OPENAI_BASE_URL)
        config.OPENAI_API_KEY = ""  # offline rule-based assistant unless a test turns OpenAI on

    def tearDown(self):
        config.OPENAI_API_KEY, config.OPENAI_BASE_URL = self._saved_ai
        os.unlink(self.db_path)

    # -- helpers
    def call(self, method, url, token=None, **kwargs):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        return getattr(self.client, method)(url, headers=headers, **kwargs)

    def get(self, url, token=None):
        return self.call("get", url, token)

    def post(self, url, body=None, token=None):
        return self.call("post", url, token, json=body or {})

    def put(self, url, body=None, token=None):
        return self.call("put", url, token, json=body or {})

    def patch(self, url, body=None, token=None):
        return self.call("patch", url, token, json=body or {})

    def delete(self, url, token=None):
        return self.call("delete", url, token)

    def register(self, email="ali@example.com", first="Ali", last="Khan", password="secret1"):
        res = self.post("/api/register", {"first_name": first, "last_name": last, "email": email, "password": password})
        self.assertEqual(res.status_code, 201, res.get_json())
        return res.get_json()["token"], res.get_json()["user"]

    def admin_token(self):
        res = self.post("/api/login", {"email": config.ADMIN_EMAIL, "password": config.ADMIN_PASSWORD})
        self.assertEqual(res.status_code, 200, res.get_json())
        return res.get_json()["token"]

    def foods(self):
        return self.get("/api/foods").get_json()["foods"]

    def food(self, name):
        return next(f for f in self.foods() if f["name"] == name)

    def order(self, token, items, **extra):
        body = {"items": items, "address": "House 12, Block 5, Clifton, Karachi", "phone": "0300 1234567", **extra}
        return self.post("/api/orders", body, token)

    def deliver(self, order_id, admin):
        for status in ("Preparing", "On the way", "Delivered"):
            res = self.patch(f"/api/admin/orders/{order_id}/status", {"status": status}, admin)
            self.assertEqual(res.status_code, 200, res.get_json())
