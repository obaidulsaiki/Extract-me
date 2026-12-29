"""
Turns parsed pages into invoices.

Spreadsheets are read by column heading. Everything else goes to the AI model in pieces that fit its
context, and an answer is only kept if the value is actually printed in the document.
"""
import logging
import os
import re
from typing import Any, Callable, Dict, List, Optional, Tuple
from python_service.extraction.normalize import amounts_in, detect_currency, normalize_date, parse_amount, parse_date, squash
from python_service.extraction.ollama_client import DEFAULT_MODEL, AnswerTooLong, extract_with_ollama
from python_service.extraction.rules import find_invoice_number, header_supplier, read_with_rules
from python_service.extraction.schemas import ExtractedInvoice, InvoiceFields, InvoiceRecord, LineItem
from python_service.extraction.tabular import read_tables
from python_service.schemas import PageContent

logger = logging.getLogger("information-extractor")

FALLBACK_METHOD = "deterministic_regex_fallback"
CHUNK_CHARS = 6000
MAX_AI_CHUNKS = int(os.getenv("MAX_AI_CHUNKS", "400"))
MANDATORY = ("invoice_number", "invoice_date", "supplier_name", "total_amount")
AMOUNTS = ("subtotal", "tax_amount", "total_amount")
TEXT_FIELDS = ("invoice_number", "invoice_date", "supplier_name", "customer_name")
Progress = Callable[[float], None]


def clean_amount(value: Optional[str]) -> Optional[float]:
    return parse_amount(value)


def split_text(text: str, limit: int = CHUNK_CHARS) -> List[str]:
    """Splits on line breaks so no table row is cut in half."""
    chunks: List[str] = []
    current = ""
    for line in text.splitlines():
        pieces = [line[i:i + limit] for i in range(0, len(line), limit)] or [""]
        for piece in pieces:
            if current and len(current) + len(piece) + 1 > limit:
                chunks.append(current)
                current = ""
            current += ("\n" if current else "") + piece
    if current.strip():
        chunks.append(current)
    return chunks


def split_invoices(pages: List[PageContent]) -> List[List[PageContent]]:
    """Groups pages by the invoice number printed on them. A page without one continues the previous invoice."""
    groups: List[Tuple[Optional[str], List[PageContent]]] = []
    for page in pages:
        number = find_invoice_number(page.text)
        if groups and (number is None or groups[-1][0] is None or number == groups[-1][0]):
            groups[-1][1].append(page)
            if groups[-1][0] is None:
                groups[-1] = (number, groups[-1][1])
        else:
            groups.append((number, [page]))
    return [g for _, g in groups]


def _ask(text: str, model: str) -> Optional[List[Dict[str, Any]]]:
    try:
        answer = extract_with_ollama(text, model=model)
        return None if answer is None else [answer]
    except AnswerTooLong:
        if len(text) < 500:
            return None
        parts = [_ask(half, model) for half in split_text(text, len(text) // 2 + 1)]
        return None if any(p is None for p in parts) else [a for p in parts for a in p]


def _printed(value: Any, squashed_text: str) -> bool:
    """True when the text contains the value, or nearly all of its words (the model may tidy OCR noise)."""
    if squash(value) and squash(value) in squashed_text:
        return True
    words = [w for w in re.findall(r"\w+", str(value).lower()) if len(w) > 2]
    return len(words) > 1 and sum(w in squashed_text for w in words) / len(words) >= 0.75


def _date_printed(value: str, text: str) -> bool:
    if squash(value) in squash(text):
        return True
    parsed = parse_date(value)
    candidates = re.findall(r"\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}(?:st|nd|rd|th)?[ -][A-Za-z]{3,9}[ ,-]+\d{4}|[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}", text)
    return parsed is not None and any(parse_date(c) == parsed for c in candidates)


def _merge(answers: List[Dict[str, Any]], text: str) -> Tuple[InvoiceFields, List[str]]:
    """Combines the answers for one invoice and drops every value that is not printed in it."""
    squashed, numbers = squash(text), amounts_in(text)
    fields: Dict[str, Any] = {}
    rejected: List[str] = []

    def on_page(amount: Optional[float]) -> Optional[float]:
        if amount is None or round(amount, 2) in numbers:
            return amount
        return -amount if round(-amount, 2) in numbers else None

    for name in TEXT_FIELDS:
        for answer in answers:
            value = str(answer.get(name) or "").strip()
            if not value or value.lower() in ("null", "none", "n/a"):
                continue
            if _date_printed(value, text) if name == "invoice_date" else (
                    squash(value) in squashed if name == "invoice_number" else _printed(value, squashed)):
                fields[name] = value
                break
            rejected.append(name)
    for name in AMOUNTS:
        # Totals sit at the end of a long invoice; earlier pages may show running totals
        for answer in reversed(answers):
            amount = parse_amount(answer.get(name))
            if amount is None:
                continue
            if on_page(amount) is not None:
                fields[name] = on_page(amount)
                break
            rejected.append(name)

    items: List[LineItem] = []
    one_amount: Dict[int, float] = {}
    for answer in answers:
        for item in answer.get("line_items") or []:
            if not isinstance(item, dict) or not _printed(item.get("description"), squashed):
                continue
            quantity = parse_amount(item.get("quantity"))
            quantity = 1.0 if quantity is None else quantity
            unit, total = on_page(parse_amount(item.get("unit_price"))), on_page(parse_amount(item.get("total_price")))
            if unit is None and total is None:
                continue
            if unit is None or total is None:
                # Receipts often print one amount per item; read it as the unit price or total the model said it was
                printed = total if unit is None else unit
                one_amount[len(items)] = printed
                total = round(printed * quantity, 4) if total is None else total
                unit = (round(total / quantity, 4) if quantity else total) if unit is None else unit
            elif unit and abs(quantity * unit - total) > 0.05:
                # A number inside the description is easily taken for the quantity
                implied = round(total / unit, 4)
                if implied > 0 and implied == round(implied, 2) and round(implied, 2) in numbers:
                    quantity = implied
            items.append(LineItem(description=str(item["description"]).strip(), quantity=quantity, unit_price=unit, total_price=total))

    expected = fields.get("subtotal", fields.get("total_amount"))
    if one_amount and expected is not None and abs(sum(i.total_price for i in items) - expected) > 0.05:
        # If the single amounts only add up as line totals, that is what they are
        as_totals = [one_amount.get(n, item.total_price) for n, item in enumerate(items)]
        if abs(sum(as_totals) - expected) <= 0.05:
            for item, total in zip(items, as_totals):
                item.unit_price = round(total / item.quantity, 4) if item.quantity else total
                item.total_price = total

    fields["invoice_date"] = normalize_date(fields.get("invoice_date"))
    fields["currency"] = detect_currency(text, next((a.get("currency") for a in answers if a.get("currency")), None))
    if fields.get("supplier_name") and squash(fields["supplier_name"]) == squash(fields.get("customer_name")):
        fields["supplier_name"] = None
    return InvoiceFields(line_items=items, **fields), [r for r in dict.fromkeys(rejected) if fields.get(r) is None]


def _same(name: str, a: Any, b: Any) -> bool:
    if a is None or b is None:
        return False
    if name in AMOUNTS:
        return abs(a - b) <= 0.01
    return squash(a) == squash(b)


def _score(fields: InvoiceFields, rules: InvoiceFields, found_by_ai: set, reading: float) -> Dict[str, float]:
    """Trust per field: found by the model, confirmed by patterns, confirmed by arithmetic, and legibility."""
    adds_up = None not in (fields.subtotal, fields.tax_amount, fields.total_amount) and abs(
        fields.subtotal + fields.tax_amount - fields.total_amount) <= 0.05
    scores: Dict[str, float] = {}
    for name in (*TEXT_FIELDS, *AMOUNTS):
        value = getattr(fields, name)
        if value is None:
            if name in MANDATORY:
                scores[name] = 0.0
            continue
        score = 0.55 if name not in found_by_ai else 0.75
        if name in found_by_ai and _same(name, value, getattr(rules, name)):
            score += 0.15
        if name in AMOUNTS and adds_up:
            score += 0.09
        scores[name] = round(score * reading, 2)
    return scores


def _read_invoice(text: str, model: str, reading: float = 1.0) -> ExtractedInvoice:
    rules = read_with_rules(text)
    answers: Optional[List[Dict[str, Any]]] = []
    for chunk in split_text(text):
        answer = _ask(chunk, model)
        if answer is None:
            answers = None
            break
        answers.extend(answer)

    notes: List[str] = []
    if not answers:
        fields, found_by_ai, method = rules, set(), FALLBACK_METHOD
    else:
        fields, rejected = _merge(answers, text)
        found_by_ai = {n for n in (*TEXT_FIELDS, *AMOUNTS) if getattr(fields, n) is not None}
        method = f"ollama_{model}"
        if rejected:
            notes.append("Discarded AI values that are not printed in the document: " + ", ".join(rejected) + ".")
        # Businesses print a tagline under their name, and the model sometimes picks the tagline
        top = [squash(line) for line in text.splitlines() if line.strip()][:3]
        chosen, header = squash(fields.supplier_name), squash(header_supplier(text))
        if chosen and header and chosen != header:
            at = next((n for n, line in enumerate(top) if chosen in line), None)
            above = next((n for n, line in enumerate(top) if header in line), None)
            if at is not None and above is not None and above < at:
                fields.supplier_name = header_supplier(text)
                found_by_ai.discard("supplier_name")
        # Patterns fill gaps the model left, at a lower trust score
        for name in (*TEXT_FIELDS, *AMOUNTS):
            if getattr(fields, name) is None and getattr(rules, name) is not None:
                if name == "supplier_name" and squash(rules.supplier_name) == squash(fields.customer_name):
                    continue
                setattr(fields, name, getattr(rules, name))
        if not fields.line_items:
            fields.line_items = rules.line_items

    return ExtractedInvoice(
        **fields.model_dump(),
        confidence_scores=_score(fields, rules, found_by_ai, reading),
        missing_fields=[n for n in MANDATORY if getattr(fields, n) is None],
        extraction_method=method,
        notes=notes,
    )


def fallback_rule_extractor(text: str) -> ExtractedInvoice:
    """Pattern matching only, without the AI model."""
    fields = read_with_rules(text)
    return ExtractedInvoice(
        **fields.model_dump(),
        confidence_scores=_score(fields, fields, set(), 1.0),
        missing_fields=[n for n in MANDATORY if getattr(fields, n) is None],
        extraction_method=FALLBACK_METHOD,
    )


def extract_invoice_data(text: str, model: str = DEFAULT_MODEL) -> ExtractedInvoice:
    """Reads one invoice from plain text."""
    return _read_invoice(text, model)


def extract_document(pages: List[PageContent], model: str = DEFAULT_MODEL, progress: Optional[Progress] = None) -> ExtractedInvoice:
    """Reads a whole file, which may be one invoice, a spreadsheet of invoices or many invoices in one PDF."""
    tables = [t for p in pages for t in p.tables if not p.is_scanned]
    records = read_tables(tables) if tables else None
    if records:
        if len(records) > 1:
            return ExtractedInvoice(kind="ledger", records=records, extraction_method="spreadsheet_columns")
        fields = records[0].model_dump(exclude={"source"})
        if fields["currency"] is None:
            fields["currency"] = detect_currency("\n".join(p.text for p in pages))
        return ExtractedInvoice(
            **fields,
            confidence_scores={n: 1.0 if fields[n] is not None else 0.0 for n in MANDATORY},
            missing_fields=[n for n in MANDATORY if fields[n] is None],
            extraction_method="spreadsheet_columns",
        )

    readable = [p for p in pages if p.text.strip()]
    groups = split_invoices(readable)
    results: List[Tuple[List[PageContent], ExtractedInvoice]] = []
    used, skipped = 0, 0
    for index, group in enumerate(groups):
        text = "\n\n".join(p.text for p in group)
        budget = MAX_AI_CHUNKS - used
        chunks = split_text(text)
        if budget <= 0:
            skipped += len(group)
            continue
        if len(chunks) > budget:
            # Keep the start (parties, number) and the end (totals)
            head = max(1, budget - budget // 3)
            skipped += round(len(group) * (1 - budget / len(chunks))) or 1
            text = "\n".join(chunks[:head] + (chunks[-(budget - head):] if budget > head else []))
        used += min(len(chunks), budget)
        results.append((group, _read_invoice(text, model, min(p.confidence for p in group))))
        if progress:
            progress((index + 1) / len(groups))

    if not results:
        return ExtractedInvoice(missing_fields=list(MANDATORY), confidence_scores={n: 0.0 for n in MANDATORY}, extraction_method="none",
                                notes=["No readable text was found in this file."])
    notes = [f"This file is very long, so about {skipped} page(s) were not read by the AI."] if skipped else []
    if len(results) == 1:
        invoice = results[0][1]
        invoice.notes += notes
        return invoice

    def pages_label(group: List[PageContent]) -> str:
        first, last = group[0].page_number, group[-1].page_number
        return f"Page {first}" if first == last else f"Pages {first}-{last}"

    methods = {r.extraction_method for _, r in results}
    return ExtractedInvoice(
        kind="batch",
        records=[InvoiceRecord(**r.model_dump(include=set(InvoiceFields.model_fields)), source=pages_label(g)) for g, r in results],
        extraction_method=FALLBACK_METHOD if FALLBACK_METHOD in methods else methods.pop(),
        notes=notes + [f"{pages_label(g)}: {n}" for g, r in results for n in r.notes],
    )
