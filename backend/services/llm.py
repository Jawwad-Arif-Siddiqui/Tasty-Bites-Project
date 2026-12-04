"""Minimal OpenAI client (standard library only, no extra packages to install).

Uses the Chat Completions endpoint with Structured Outputs, so the model must answer with JSON that follows our schema.
The API key is never logged and never included in error messages.
"""
import json
import logging
import urllib.error
import urllib.request

import config

log = logging.getLogger("tastybites.llm")


class LlmError(Exception):
    """kind: auth | quota | model | network | server | bad_request | bad_response | blocked"""

    def __init__(self, kind, message):
        super().__init__(message)
        self.kind = kind


def is_enabled():
    return bool(config.OPENAI_API_KEY)


def _request(body):
    url = f"{config.OPENAI_BASE_URL}/v1/chat/completions"
    headers = {"Content-Type": "application/json", "Authorization": f"Bearer {config.OPENAI_API_KEY}"}
    request = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=config.OPENAI_TIMEOUT_SECONDS) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            detail = json.loads(error.read().decode()).get("error", {}).get("message", "") or ""
        except (ValueError, AttributeError):
            pass
        detail = detail.replace(config.OPENAI_API_KEY, "***")  # an error message must never leak the key
        kind = {400: "bad_request", 401: "auth", 403: "auth", 404: "model", 429: "quota"}.get(error.code, "server")
        if error.code == 403 and "model" in detail.lower():
            kind = "model"
        raise LlmError(kind, f"OpenAI returned HTTP {error.code}: {detail[:200]}") from None
    except (urllib.error.URLError, TimeoutError, OSError) as error:
        raise LlmError("network", f"Could not reach OpenAI ({type(error).__name__})") from None
    except ValueError:
        raise LlmError("bad_response", "OpenAI sent a response that is not JSON") from None


def _post(body):
    """One call. Some newer models only accept their default temperature: if rejected, retry without it."""
    try:
        return _request(body)
    except LlmError as error:
        if error.kind == "bad_request" and "temperature" in str(error).lower() and "temperature" in body:
            lean = {k: v for k, v in body.items() if k != "temperature"}
            return _request(lean)
        raise


def _extract_text(data):
    choices = data.get("choices") or []
    if not choices:
        raise LlmError("bad_response", "OpenAI returned no answer")
    choice = choices[0]
    message = choice.get("message") or {}
    if message.get("refusal"):
        raise LlmError("blocked", "OpenAI declined to answer this message")
    text = (message.get("content") or "").strip()
    if not text:
        if choice.get("finish_reason") == "content_filter":
            raise LlmError("blocked", "Answer blocked by OpenAI content filter")
        raise LlmError("bad_response", "OpenAI returned an empty answer")
    return text


def generate_json(system_text, messages, schema, *, max_tokens=700):
    """Ask OpenAI for a JSON answer that follows `schema`. `messages` are {"role": "user"|"assistant", "content": str}."""
    body = {
        "model": config.OPENAI_MODEL,
        "messages": [{"role": "system", "content": system_text}, *messages],
        "temperature": 0.4,
        "max_completion_tokens": max_tokens,
        "response_format": {"type": "json_schema", "json_schema": {"name": "tasty_bites_reply", "strict": True, "schema": schema}},
    }
    data = _post(body)
    text = _extract_text(data)
    try:
        result = json.loads(text)
    except ValueError:
        raise LlmError("bad_response", "OpenAI answer was not valid JSON") from None
    if not isinstance(result, dict):
        raise LlmError("bad_response", "OpenAI answer had the wrong shape")
    return result
