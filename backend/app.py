"""Tasty Bites backend entry point.

Run with:  python app.py   (then open http://127.0.0.1:5000)
The same server also serves the HTML/CSS/JS frontend from ../frontend.
"""
import logging

from flask import Flask, g, jsonify, send_from_directory
from werkzeug.exceptions import HTTPException

import config
import database
from errors import ApiError
from routes import admin, auth, orders, public

log = logging.getLogger("tastybites")


def create_app(overrides=None):
    app = Flask(__name__, static_folder=str(config.FRONTEND_DIR), static_url_path="")
    app.config.update(DB_PATH=config.DB_PATH, SECRET_KEY=config.SECRET_KEY, JSON_SORT_KEYS=False,
                      MAX_CONTENT_LENGTH=4 * 1024 * 1024)
    app.config.update(overrides or {})

    conn = database.connect(app.config["DB_PATH"])
    database.init_db(conn)
    conn.close()

    for blueprint in (auth.bp, public.bp, orders.bp, admin.bp):
        app.register_blueprint(blueprint)

    @app.teardown_appcontext
    def close_db(_error=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.after_request
    def add_headers(response):
        response.headers["Access-Control-Allow-Origin"] = config.CORS_ORIGIN
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.errorhandler(ApiError)
    def handle_api_error(error):
        return jsonify({"success": False, "message": error.message, "field": error.field}), error.status

    @app.errorhandler(404)
    def handle_404(_error):
        return jsonify({"success": False, "message": "Not found"}), 404

    @app.errorhandler(405)
    def handle_405(_error):
        return jsonify({"success": False, "message": "Method not allowed"}), 405

    @app.errorhandler(413)
    def handle_413(_error):
        return jsonify({"success": False, "message": "The uploaded image is too large"}), 413

    @app.errorhandler(Exception)
    def handle_unexpected(error):
        if isinstance(error, HTTPException):
            return jsonify({"success": False, "message": error.description}), error.code
        log.exception("Unhandled error")
        return jsonify({"success": False, "message": "Something went wrong on the server"}), 500

    @app.get("/")
    def index():
        return send_from_directory(config.FRONTEND_DIR, "index.html")

    return app


if __name__ == "__main__":
    application = create_app()
    engine = f"OpenAI ({config.OPENAI_MODEL})" if config.OPENAI_API_KEY else "built-in rule-based assistant (no OpenAI key set in backend/.env)"
    print("\n  Tasty Bites is running at http://127.0.0.1:5000")
    print(f"  Chatbot engine: {engine}")
    print(f"  Admin panel:  http://127.0.0.1:5000/admin.html  ({config.ADMIN_EMAIL} / {config.ADMIN_PASSWORD})\n")
    application.run(debug=True, port=5000)
