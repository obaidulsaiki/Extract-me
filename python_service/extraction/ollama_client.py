import os
import json
import logging
import requests
from typing import Dict, Any, Optional

logger = logging.getLogger("ollama-client")

OLLAMA_BASE_URL = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
# Loading the model from disk can take well over a minute, so the read timeout must cover a cold start.
READ_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "240"))
# Warm-up and extraction must agree on these, or Ollama reloads the model
MODEL_OPTIONS = {"num_ctx": int(os.getenv("OLLAMA_NUM_CTX", "8192"))}
KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "30m")

EXTRACTION_SYSTEM_PROMPT = """You are a strict, high-accuracy financial document information extractor.
Analyze the provided document text and extract the structured financial data.
You MUST output ONLY valid JSON conforming to the given schema.
CRITICAL RULES:
1. NEVER invent, hallucinate, or guess values. If a field is not present or uncertain, return null.
2. Do not invent line items. Only extract line items explicitly printed in the text.
3. Clean numeric fields: output numbers as floats without currency symbols (e.g. 1250.00, not "$1,250.00"). Keep minus signs.
4. Output the ISO 4217 currency code (e.g. USD, EUR, GBP).
5. supplier_name is the business that issued the document, usually the name at the top. customer_name is who is billed ("Bill to").
6. Copy subtotal, tax and total exactly as printed, even if they do not add up.
7. Tax, shipping and totals rows are not line items.
"""

def _nullable(kind: str) -> Dict[str, Any]:
    return {"type": [kind, "null"]}

# Ollama constrains decoding to this schema, so the reply always has the right shape
RESPONSE_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        **{f: _nullable("string") for f in ("invoice_number", "invoice_date", "supplier_name", "customer_name", "currency")},
        **{f: _nullable("number") for f in ("subtotal", "tax_amount", "total_amount")},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "description": {"type": "string"},
                    "quantity": _nullable("number"),
                    "unit_price": _nullable("number"),
                    "total_price": _nullable("number"),
                },
                "required": ["description", "quantity", "unit_price", "total_price"],
            },
        },
    },
}
RESPONSE_SCHEMA["required"] = list(RESPONSE_SCHEMA["properties"])

class AnswerTooLong(Exception):
    """The reply was cut off, so the text must be sent in smaller pieces."""

def extract_with_ollama(text: str, model: str = DEFAULT_MODEL, timeout: tuple = (1.5, READ_TIMEOUT_SECONDS)) -> Optional[Dict[str, Any]]:
    """
    Sends document text to Ollama and returns the parsed answer, or None if the model is unavailable.
    The short connect timeout keeps an offline Ollama from hanging the pipeline.
    """
    payload = {
        "model": model,
        "system": EXTRACTION_SYSTEM_PROMPT,
        "prompt": f"Document text:\n\n{text}\n\nExtract the structured JSON:",
        "format": RESPONSE_SCHEMA,
        "stream": False,
        "keep_alive": KEEP_ALIVE,
        "options": {**MODEL_OPTIONS, "temperature": 0.0, "top_p": 0.1, "num_predict": 4096},
    }
    try:
        response = requests.post(f"{OLLAMA_BASE_URL}/api/generate", json=payload, timeout=timeout)
        if response.status_code != 200:
            logger.warning(f"Ollama returned status code {response.status_code}: {response.text}")
            return None
        data = response.json()
        if data.get("done_reason") == "length":
            raise AnswerTooLong()
        answer = json.loads(data.get("response", "{}"))
        return answer if isinstance(answer, dict) else None
    except requests.exceptions.ConnectionError:
        logger.warning(f"Ollama is not running at {OLLAMA_BASE_URL}. Falling back to pattern matching.")
        return None
    except (requests.RequestException, ValueError) as e:
        logger.error(f"Error calling Ollama: {e}")
        return None

def ollama_ready(model: str = DEFAULT_MODEL) -> bool:
    """True when Ollama answers and has the model installed."""
    try:
        tags = requests.get(f"{OLLAMA_BASE_URL}/api/tags", timeout=2).json()
        return any(m.get("name") in (model, f"{model}:latest") for m in tags.get("models", []))
    except (requests.RequestException, ValueError):
        return False

def warm_up_model(model: str = DEFAULT_MODEL) -> bool:
    """Loads the model into memory so the first document does not pay the cold-start cost."""
    try:
        response = requests.post(
            f"{OLLAMA_BASE_URL}/api/generate",
            json={"model": model, "keep_alive": KEEP_ALIVE, "options": MODEL_OPTIONS},
            timeout=(1.5, READ_TIMEOUT_SECONDS)
        )
        if response.status_code == 200:
            logger.info(f"Model {model} is loaded and ready.")
            return True
        logger.warning(f"Could not load model {model}: {response.status_code} {response.text}")
    except requests.RequestException as e:
        logger.warning(f"Could not load model {model}: {e}")
    return False
