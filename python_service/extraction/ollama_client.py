import os
import json
import logging
import requests
from typing import Dict, Any, Optional

logger = logging.getLogger("ollama-client")

OLLAMA_BASE_URL = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5-invoice:3b")

EXTRACTION_SYSTEM_PROMPT = """You are a strict, high-accuracy financial document information extractor.
Analyze the provided document text and extract the structured financial data.
You MUST output ONLY valid JSON conforming to the schema below.
CRITICAL RULES:
1. NEVER invent, hallucinate, or guess values. If a field is not present or uncertain, return null.
2. Do not invent line items. Only extract line items explicitly printed in the text.
3. Clean numeric fields: output numbers as floats without currency symbols (e.g. 1250.00, not "$1,250.00").
4. Output standard ISO 4217 currency code (e.g. USD, EUR, GBP).

JSON Schema:
{
  "invoice_number": string | null,
  "invoice_date": string | null,
  "supplier_name": string | null,
  "customer_name": string | null,
  "currency": string,
  "subtotal": float | null,
  "tax_amount": float | null,
  "total_amount": float | null,
  "line_items": [
    {
      "description": string,
      "quantity": float,
      "unit_price": float,
      "total_price": float
    }
  ]
}
"""

def extract_with_ollama(text: str, model: str = DEFAULT_MODEL, timeout: tuple = (1.5, 25.0)) -> Optional[Dict[str, Any]]:
    """
    Sends document text to local Ollama with JSON schema constraints.
    Returns parsed dictionary or None if Ollama is unreachable.
    Uses (connect_timeout=1.5s, read_timeout=25s) to prevent hanging when Ollama is offline.
    """
    url = f"{OLLAMA_BASE_URL}/api/generate"
    payload = {
        "model": model,
        "system": EXTRACTION_SYSTEM_PROMPT,
        "prompt": f"Document text:\n\n{text[:6000]}\n\nExtract the structured JSON:",
        "format": "json",
        "stream": False,
        "options": {
            "temperature": 0.0,
            "top_p": 0.1
        }
    }

    try:
        response = requests.post(url, json=payload, timeout=timeout)
        if response.status_code == 200:
            data = response.json()
            raw_response = data.get("response", "{}")
            return json.loads(raw_response)
        else:
            logger.warning(f"Ollama returned status code {response.status_code}: {response.text}")
            return None
    except requests.exceptions.ConnectionError:
        logger.warning(f"Ollama is not running at {OLLAMA_BASE_URL}. Falling back to deterministic rule extraction.")
        return None
    except Exception as e:
        logger.error(f"Error calling Ollama: {e}")
        return None
