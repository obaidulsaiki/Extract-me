"""Turns printed amounts, dates and currencies into comparable values."""
import re
from datetime import date, datetime
from typing import Any, Optional, Set

AMOUNT = r"\(?-?\s*[$€£¥₹]?\s*-?\d[\d.,' ]*\d\)?-?|\(?-?\s*[$€£¥₹]?\s*-?\d\)?-?"
CURRENCY_SYMBOLS = {"€": "EUR", "£": "GBP", "¥": "JPY", "₹": "INR", "$": "USD"}
CURRENCY_CODES = ("USD", "EUR", "GBP", "CAD", "AUD", "INR", "JPY", "CHF", "BDT", "SGD", "AED", "SEK", "NOK", "DKK", "CNY")
_CODE_RE = re.compile(r"\b(" + "|".join(CURRENCY_CODES) + r")\b")
_DATE_FORMATS = (
    "%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d", "%d %B %Y", "%d %b %Y", "%B %d %Y", "%b %d %Y", "%d-%b-%Y", "%d-%B-%Y",
)


def parse_amount(value: Any) -> Optional[float]:
    """Reads 1,234.56 / 1.234,56 / 1 234,56 / (500.00) / $-500 / 500-. Returns None if it is not a number."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return round(float(value), 4) if value == value else None
    text = str(value).strip()
    negative = "-" in text or (text.startswith("(") and text.endswith(")"))
    digits = re.sub(r"[^\d.,]", "", text).strip(".,")
    if not digits:
        return None
    last_dot, last_comma = digits.rfind("."), digits.rfind(",")
    if last_dot >= 0 and last_comma >= 0:
        decimal = "." if last_dot > last_comma else ","
    else:
        separator = "." if last_dot >= 0 else ","
        count = digits.count(separator)
        tail = len(digits) - digits.rfind(separator) - 1
        # A lone comma before three digits groups thousands; a lone dot is a decimal point
        decimal = separator if count == 1 and (separator == "." or tail != 3) else ""
    whole = digits if not decimal else digits[: digits.rfind(decimal)]
    fraction = "" if not decimal else digits[digits.rfind(decimal) + 1:]
    number = re.sub(r"\D", "", whole) + ("." + fraction if fraction else "")
    try:
        result = round(float(number), 4)
    except ValueError:
        return None
    return -result if negative and result else result


def amounts_in(text: str) -> Set[float]:
    """Every number printed in the text, used to prove an extracted amount is real."""
    found: Set[float] = set()
    for line in text.splitlines():
        for pattern in (AMOUNT, r"-?\d[\d.,]*"):
            for match in re.finditer(pattern, line):
                amount = parse_amount(match.group(0))
                if amount is not None:
                    found.add(round(amount, 2))
    return found


def parse_date(value: Any) -> Optional[date]:
    """Parses unambiguous dates only: 03/04/2026 could be March or April, so it returns None."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = re.sub(r"(\d)(st|nd|rd|th)\b", r"\1", str(value).strip(), flags=re.IGNORECASE).replace(",", " ")
    text = re.sub(r"[T ]\d{1,2}:\d{2}.*$", "", re.sub(r"\s+", " ", text)).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            pass
    match = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", text)
    if match:
        first, second, year = map(int, match.groups())
        try:
            if first > 12 or first == second:
                return date(year, second, first)
            if second > 12:
                return date(year, first, second)
        except ValueError:
            return None
    return None


def normalize_date(value: Any) -> Optional[str]:
    """ISO date when it can only mean one day, otherwise the text exactly as printed."""
    if value is None or not str(value).strip():
        return None
    parsed = parse_date(value)
    return parsed.isoformat() if parsed else str(value).strip()


def detect_currency(text: str, suggested: Optional[str] = None) -> Optional[str]:
    """Currency printed in the text. The model's suggestion only settles what a bare $ means."""
    code = _CODE_RE.search(text)
    if code:
        return code.group(1)
    for symbol, name in CURRENCY_SYMBOLS.items():
        if symbol in text:
            suggested = (suggested or "").upper()
            return suggested if symbol == "$" and suggested in ("CAD", "AUD", "SGD") and suggested in text.upper() else name
    return None


def squash(value: Any) -> str:
    """Letters and digits only, lower case, for comparing text regardless of layout."""
    return re.sub(r"[\W_]+", "", str(value or "")).lower()
