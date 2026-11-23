import re
import logging
from typing import Dict, Any, List, Optional
from python_service.extraction.schemas import ExtractedInvoice, LineItem
from python_service.extraction.ollama_client import extract_with_ollama

logger = logging.getLogger("information-extractor")

CURRENCY_SYMBOLS = {
    "$": "USD",
    "€": "EUR",
    "£": "GBP",
    "¥": "JPY",
    "₹": "INR",
    "CHF": "CHF",
    "CAD": "CAD",
    "AUD": "AUD"
}

def clean_amount(val_str: Optional[str]) -> Optional[float]:
    if not val_str:
        return None
    cleaned = re.sub(r"[^\d.-]", "", val_str.replace(",", ""))
    try:
        return round(float(cleaned), 4)
    except ValueError:
        return None

def fallback_rule_extractor(text: str) -> ExtractedInvoice:
    """
    High-precision deterministic rule-based extractor used as fallback or baseline.
    Extracts patterns without hallucination.
    """
    # 1. Invoice Number (require number/no/# or explicit colon/hash delimiter)
    inv_match = re.search(r"(?:invoice\s*(?:number|no\.?|#)\s*[:#.]?\s*|invoice\s*[:#]\s*)([A-Za-z0-9-_/]+)", text, re.IGNORECASE)
    invoice_number = inv_match.group(1).strip() if inv_match else None

    # 2. Date
    date_match = re.search(r"(?:date|dated)\s*[:#.]?\s*(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})", text, re.IGNORECASE)
    invoice_date = date_match.group(1).strip() if date_match else None

    # 3. Currency
    currency = "USD"
    for sym, code in CURRENCY_SYMBOLS.items():
        if sym in text:
            currency = code
            break
    curr_code_match = re.search(r"\b(USD|EUR|GBP|CAD|AUD|INR)\b", text)
    if curr_code_match:
        currency = curr_code_match.group(1)

    # 4. Amounts
    subtotal = None
    sub_match = re.search(r"\b(?:subtotal|sub-total|net amount)\b\s*[:#.]?\s*[$€£]?\s*([\d,]+\.?\d*)", text, re.IGNORECASE)
    if sub_match:
        subtotal = clean_amount(sub_match.group(1))

    tax_amount = None
    tax_match = re.search(r"\b(?:tax|vat|gst)\b\s*(?:\([^)]*\))?\s*[:#.]?\s*[$€£]?\s*([\d,]+\.?\d*)", text, re.IGNORECASE)
    if tax_match:
        tax_amount = clean_amount(tax_match.group(1))

    total_amount = None
    # Use negative lookbehind or strict word boundaries to never match 'subtotal' as 'total'
    total_match = re.search(r"(?<!sub)\b(?:grand total|total payable|amount due|total due|total amount|total)\b\s*[:#.]?\s*[$€£]?\s*([\d,]+\.?\d*)", text, re.IGNORECASE)
    if total_match:
        total_amount = clean_amount(total_match.group(1))

    # 5. Supplier / Customer
    supplier = None
    supp_match = re.search(r"(?:supplier|vendor|from)\s*[:#.]?\s*([A-Za-z0-9 &.,'-]+)", text, re.IGNORECASE)
    if supp_match:
        supplier = supp_match.group(1).strip()[:60]

    customer = None
    cust_match = re.search(r"(?:bill to|customer|client|to)\s*[:#.]?\s*([A-Za-z0-9 &.,'-]+)", text, re.IGNORECASE)
    if cust_match:
        customer = cust_match.group(1).strip()[:60]

    # Calculate confidence scores
    conf: Dict[str, float] = {}
    missing: List[str] = []

    for field, val in [
        ("invoice_number", invoice_number),
        ("invoice_date", invoice_date),
        ("supplier_name", supplier),
        ("total_amount", total_amount)
    ]:
        if val is not None:
            conf[field] = 0.8800
        else:
            conf[field] = 0.0000
            missing.append(field)

    return ExtractedInvoice(
        invoice_number=invoice_number,
        invoice_date=invoice_date,
        supplier_name=supplier,
        customer_name=customer,
        currency=currency,
        subtotal=subtotal,
        tax_amount=tax_amount,
        total_amount=total_amount,
        line_items=[],
        confidence_scores=conf,
        missing_fields=missing,
        extraction_method="deterministic_regex_fallback"
    )

def extract_invoice_data(text: str, model: str = "qwen2.5:3b") -> ExtractedInvoice:
    """
    Main extraction orchestrator: queries Ollama Qwen 2.5 3B with JSON constraints;
    validates and falls back to deterministic rule engine if needed.
    """
    ollama_res = extract_with_ollama(text, model=model)

    if ollama_res and isinstance(ollama_res, dict):
        # Convert line items
        raw_items = ollama_res.get("line_items", [])
        line_items: List[LineItem] = []
        for item in raw_items:
            if isinstance(item, dict) and item.get("description"):
                line_items.append(LineItem(
                    description=str(item.get("description", "")).strip(),
                    quantity=float(item.get("quantity", 1.0) or 1.0),
                    unit_price=float(item.get("unit_price", 0.0) or 0.0),
                    total_price=float(item.get("total_price", 0.0) or 0.0)
                ))

        invoice_number = ollama_res.get("invoice_number")
        invoice_date = ollama_res.get("invoice_date")
        supplier_name = ollama_res.get("supplier_name")
        customer_name = ollama_res.get("customer_name")
        currency = ollama_res.get("currency") or "USD"
        subtotal = float(ollama_res["subtotal"]) if ollama_res.get("subtotal") is not None else None
        tax_amount = float(ollama_res["tax_amount"]) if ollama_res.get("tax_amount") is not None else None
        total_amount = float(ollama_res["total_amount"]) if ollama_res.get("total_amount") is not None else None

        # Build confidence scores and missing fields
        conf: Dict[str, float] = {}
        missing: List[str] = []

        mandatory = [
            ("invoice_number", invoice_number),
            ("invoice_date", invoice_date),
            ("supplier_name", supplier_name),
            ("total_amount", total_amount)
        ]

        for field, val in mandatory:
            if val is not None and str(val).strip() != "":
                # Field present from LLM
                conf[field] = 0.9500
            else:
                conf[field] = 0.0000
                missing.append(field)

        return ExtractedInvoice(
            invoice_number=str(invoice_number).strip() if invoice_number else None,
            invoice_date=str(invoice_date).strip() if invoice_date else None,
            supplier_name=str(supplier_name).strip() if supplier_name else None,
            customer_name=str(customer_name).strip() if customer_name else None,
            currency=currency,
            subtotal=subtotal,
            tax_amount=tax_amount,
            total_amount=total_amount,
            line_items=line_items,
            confidence_scores=conf,
            missing_fields=missing,
            extraction_method=f"ollama_{model}"
        )

    # If Ollama failed or returned empty, execute deterministic rule extraction
    return fallback_rule_extractor(text)
