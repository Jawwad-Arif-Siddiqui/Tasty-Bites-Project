import os

# Tests must never call the real OpenAI API, even if backend/.env contains a key.
os.environ["TB_OPENAI_API_KEY"] = ""
os.environ["OPENAI_API_KEY"] = ""
