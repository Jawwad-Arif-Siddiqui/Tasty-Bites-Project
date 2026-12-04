"""Checks that your OpenAI API key works.   Usage:  python check_openai.py"""
import json
import sys
import urllib.error
import urllib.request

import config
from services import llm

ADVICE = {
    "auth": "OpenAI rejected the key. Check that it was copied completely (no spaces, starts with sk-), that it has not been deleted,\n"
            "and create a fresh one at https://platform.openai.com/api-keys if needed.",
    "model": "This model is not available for your key. Pick one from the list below and put it in backend/.env as TB_OPENAI_MODEL=...",
    "quota": "No credit left or rate limit reached. Check Billing at https://platform.openai.com/settings/organization/billing\n"
             "(a new key needs prepaid credit). Until then the website keeps working with the built-in assistant.",
    "network": "Could not connect. Check your internet connection, proxy or firewall.",
    "server": "OpenAI had a temporary problem. Try again in a moment.",
    "blocked": "OpenAI declined the test message. Try again.",
    "bad_request": "OpenAI rejected the request format. Check TB_OPENAI_MODEL (use a chat model such as gpt-4o-mini).",
    "bad_response": "OpenAI answered, but not in the expected format. Try again or choose another model.",
}


def list_models():
    request = urllib.request.Request(f"{config.OPENAI_BASE_URL}/v1/models", headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"})
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            models = json.loads(response.read().decode()).get("data", [])
        return sorted(m["id"] for m in models if m.get("id", "").startswith(("gpt-", "o1", "o3", "o4")))
    except (urllib.error.URLError, ValueError, OSError):
        return []


def main():
    if not config.OPENAI_API_KEY:
        print("No key found. Put TB_OPENAI_API_KEY=your_key in backend/.env (replace the word youapikey).")
        return 1
    print(f"Key found ({len(config.OPENAI_API_KEY)} characters). Model: {config.OPENAI_MODEL}. Asking OpenAI to say hello...")
    schema = {"type": "object", "additionalProperties": False, "properties": {"reply": {"type": "string"}}, "required": ["reply"]}
    try:
        result = llm.generate_json("Answer with JSON only.", [{"role": "user", "content": "Say hello in five words."}], schema, max_tokens=60)
    except llm.LlmError as error:
        print(f"\nFAILED ({error.kind}): {error}\n{ADVICE.get(error.kind, '')}")
        if error.kind == "model":
            print("\nModels available for your key:", ", ".join(list_models()) or "(could not list them)")
        return 1
    print(f"\nSUCCESS. OpenAI replied: {result.get('reply')!r}")
    print("Your chatbot will now use OpenAI. Restart the server if it was already running.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
