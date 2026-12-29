"""Pattern-based extraction: cross-checks the AI model and stands in when it is unavailable."""
import re
from typing import List, Optional
from python_service.extraction.normalize import AMOUNT, detect_currency, normalize_date, parse_amount
from python_service.extraction.schemas import InvoiceFields, LineItem

INVOICE_NUMBER = re.compile(
    r"(?:invoice|receipt|bill)(?:\s*/\s*invoice)?[ \t]*(?:number|num|no\b\.?|id\b|#)[ \t]*[:#.]*[ \t]*\n?[ \t]*#?([A-Za-z0-9][\w/-]*)"
    r"|(?:invoice|receipt)[ \t]*[:#][ \t]*([A-Za-z0-9][\w/-]*)",
    re.IGNORECASE,
)
_DATE_VALUE = (
    r"(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[ -][A-Za-z]{3,9}[ ,-]+\d{4}"
    r"|[A-Za-z]{3,9} \d{1,2}(?:st|nd|rd|th)?,? \d{4})"
)
_DATE = re.compile(r"(?<!due )(?<!due)\b(?:invoice date|date of issue|issue date|date|dated)[ \t]*[:#.]?[ \t]*\n?[ \t]*" + _DATE_VALUE, re.IGNORECASE)
_TAIL = r"[ \t]*(?:\([^)\n]*\)|\d+(?:\.\d+)?[ \t]*%)?[ \t]*(?:payable|due)?[ \t]*[:.]?\s*(?:USD|EUR|GBP|CAD|AUD|INR|BDT)?[ \t]*(" + AMOUNT + ")"
_SUBTOTAL = re.compile(r"\b(?:sub[ -]?total|net amount|total before tax)" + _TAIL, re.IGNORECASE)
_TAX = re.compile(r"\b(?:sales tax|total tax|tax|vat|gst)" + _TAIL, re.IGNORECASE)
_TOTALS = [
    re.compile(p + _TAIL, re.IGNORECASE)
    for p in (r"\b(?:grand total|total payable|total due|amount due|balance due|total amount)", r"(?<!sub)(?<!sub[ -])\btotal")
]
_SUPPLIER = re.compile(r"^[ \t]*(?:supplier|vendor|seller|from)(?:[ \t]+name)?[ \t]*[:#][ \t]*([^\n]+)", re.IGNORECASE | re.MULTILINE)
_CUSTOMER = re.compile(r"\b(?:billed to|bill to|customer|client|sold to)(?:[ \t]+name)?[ \t]*[:#]?[ \t]*\n?[ \t]*([^\n]+)", re.IGNORECASE)
_NOT_A_NAME = re.compile(
    r"\b(dear|invoice|receipt|statement|bill|date|page|total|subtotal|tax|qty|quantity|amount|description|terms|payable|scanned|sheet|phone|email|due)\b|@|www\.|://",
    re.IGNORECASE,
)
_ITEM = re.compile(r"^(.*?[A-Za-z].*?)\s+(\d+(?:\.\d+)?)\s+(" + AMOUNT + r")\s+(" + AMOUNT + r")$")
_RECEIPT_ITEM = re.compile(r"^(.*?[A-Za-z].*?)\s*\([x×](\d+)\)\s+(" + AMOUNT + r")$", re.IGNORECASE)
_TABLE_END = re.compile(r"^\s*(sub[ -]?total|total|tax|vat|grand total|amount due)\b", re.IGNORECASE)


def _first_part(line: str) -> str:
    """Drops whatever sits in the next column of a layout-preserved row."""
    return re.split(r"\s{3,}|\t", line.strip())[0].strip(" =*-_:|")


def find_invoice_number(text: str) -> Optional[str]:
    for match in INVOICE_NUMBER.finditer(text):
        candidate = match.group(1) or match.group(2)
        if any(c.isdigit() for c in candidate):
            return candidate.rstrip("-/_")
    return None


def header_supplier(text: str) -> Optional[str]:
    """The business name usually opens the page. Only accepts a line that looks like one."""
    for line in [l for l in text.splitlines() if l.strip()][:3]:
        name = _first_part(line)
        if 3 <= len(name) <= 60 and re.search(r"[A-Za-z]{3}", name) and not re.search(r"\d{3}", name) and not _NOT_A_NAME.search(name):
            return name
    return None


def _amount(pattern: re.Pattern, text: str) -> Optional[float]:
    match = pattern.search(text)
    return parse_amount(match.group(1)) if match else None


def _line_items(text: str) -> List[LineItem]:
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    items: List[LineItem] = []
    index = 0
    while index < len(lines):
        line = lines[index]
        if _TABLE_END.match(line):
            index += 1
            continue
        row, receipt = _ITEM.match(line), _RECEIPT_ITEM.match(line)
        stacked = lines[index + 1:index + 4]
        if row:
            items.append(LineItem(
                description=row.group(1).strip(), quantity=float(row.group(2)),
                unit_price=parse_amount(row.group(3)) or 0.0, total_price=parse_amount(row.group(4)) or 0.0))
        elif receipt:
            quantity, total = float(receipt.group(2)), parse_amount(receipt.group(3)) or 0.0
            items.append(LineItem(
                description=receipt.group(1).strip(), quantity=quantity,
                unit_price=round(total / quantity, 4) if quantity else total, total_price=total))
        elif (len(stacked) == 3 and re.search(r"[A-Za-z]{2}", line) and re.fullmatch(r"\d+(\.\d+)?", stacked[0])
              and all(re.fullmatch(AMOUNT, s) for s in stacked[1:])):
            items.append(LineItem(
                description=line, quantity=float(stacked[0]),
                unit_price=parse_amount(stacked[1]) or 0.0, total_price=parse_amount(stacked[2]) or 0.0))
            index += 3
        index += 1
    return items


def read_with_rules(text: str) -> InvoiceFields:
    date = _DATE.search(text)
    supplier = _SUPPLIER.search(text)
    customer = _CUSTOMER.search(text)
    total = next((a for a in (_amount(p, text) for p in _TOTALS) if a is not None), None)
    return InvoiceFields(
        invoice_number=find_invoice_number(text),
        invoice_date=normalize_date(date.group(1)) if date else None,
        supplier_name=_first_part(supplier.group(1)) if supplier else header_supplier(text),
        customer_name=(_first_part(customer.group(1)) or None) if customer else None,
        currency=detect_currency(text),
        subtotal=_amount(_SUBTOTAL, text),
        tax_amount=_amount(_TAX, text),
        total_amount=total,
        line_items=_line_items(text),
    )
