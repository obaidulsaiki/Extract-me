import logging
import re
from difflib import SequenceMatcher
from typing import List, Dict, Any, Optional, Tuple
from python_service.extraction.normalize import parse_date
from python_service.extraction.schemas import ExtractedInvoice, InvoiceFields
from python_service.validation.schemas import (
    ValidationSeverity,
    ValidationRuleResult,
    DocumentValidationReport,
    CrossDocumentReconciliation,
    RecordMatch,
)

logger = logging.getLogger("validation-engine")

ROUNDING_TOLERANCE = 0.0500  # Permissible float rounding discrepancy
LOW_CONFIDENCE = 0.5
MAX_REPORTED_FAILURES = 50

def _check_arithmetic(doc: InvoiceFields, check, prefix: str = "") -> None:
    if None not in (doc.subtotal, doc.tax_amount, doc.total_amount):
        expected, actual = round(doc.subtotal + doc.tax_amount, 4), round(doc.total_amount, 4)
        passed = abs(expected - actual) <= ROUNDING_TOLERANCE
        check("arithmetic_subtotal_tax_sum", passed, ValidationSeverity.CRITICAL,
              prefix + (f"Subtotal plus tax equals the total ({actual:,.2f})." if passed else
                        f"Subtotal {doc.subtotal:,.2f} + tax {doc.tax_amount:,.2f} = {expected:,.2f}, but the total says {actual:,.2f}."),
              "CALCULATION_MISMATCH_TOTAL", expected=expected, actual=actual)

    if doc.line_items and doc.subtotal is not None:
        items_sum, subtotal = round(sum(i.total_price for i in doc.line_items), 4), round(doc.subtotal, 4)
        passed = abs(items_sum - subtotal) <= ROUNDING_TOLERANCE
        check("arithmetic_line_items_sum", passed, ValidationSeverity.WARNING,
              prefix + (f"Line items add up to the subtotal ({subtotal:,.2f})." if passed else
                        f"Line items add up to {items_sum:,.2f}, but the subtotal says {subtotal:,.2f}."),
              "LINE_ITEMS_SUBTOTAL_MISMATCH", expected=subtotal, actual=items_sum)

    wrong = [i.description for i in doc.line_items if abs(i.quantity * i.unit_price - i.total_price) > max(ROUNDING_TOLERANCE, abs(i.quantity) * 0.005)]
    if doc.line_items:
        check("line_item_math", not wrong, ValidationSeverity.WARNING,
              prefix + (f"Quantity x price does not match the line total for: {', '.join(wrong[:3])}." if wrong else
                        "Quantity x price matches every line total."), "LINE_ITEM_MATH_MISMATCH")

    if doc.total_amount is not None:
        check("positive_total_amount", doc.total_amount > 0, ValidationSeverity.CRITICAL,
              prefix + ("The total is positive." if doc.total_amount > 0 else f"The total must be above zero, but it is {doc.total_amount:,.2f}."),
              "NON_POSITIVE_TOTAL", actual=doc.total_amount)

def _check_invoice(doc: ExtractedInvoice, check) -> None:
    for field in ("invoice_number", "invoice_date", "supplier_name", "total_amount"):
        value = getattr(doc, field)
        present, label = value is not None and str(value).strip() != "", field.replace("_", " ").capitalize()
        check(f"mandatory_field_{field}", present, ValidationSeverity.CRITICAL,
              f"{label} is present." if present else f"{label} is missing.", f"MISSING_{field.upper()}", field=field)
    if doc.invoice_date:
        clear = parse_date(doc.invoice_date) is not None
        check("clear_invoice_date", clear, ValidationSeverity.WARNING,
              "The invoice date is clear." if clear else f"'{doc.invoice_date}' could mean more than one day. Enter it as YYYY-MM-DD.",
              "UNCLEAR_DATE", field="invoice_date")
    _check_arithmetic(doc, check)

def _check_records(doc: ExtractedInvoice, check) -> None:
    """Reports problems per record, and one summary line when there are none."""
    failures = []

    def record_check(name, passed, severity, message, tag="", **extra):
        if not passed:
            failures.append((name, severity, message, tag, extra))

    seen = set()
    for index, record in enumerate(doc.records, start=1):
        label = f"{record.invoice_number or record.source or f'Record {index}'}: "
        for field in ("invoice_number", "total_amount"):
            record_check(f"mandatory_field_{field}", getattr(record, field) is not None, ValidationSeverity.CRITICAL,
                         f"{label}{field.replace('_', ' ')} is missing.", f"MISSING_{field.upper()}")
        _check_arithmetic(record, record_check, label)
        key = ((record.supplier_name or "").strip().lower(), (record.invoice_number or "").strip().lower())
        if key[1]:
            record_check("duplicate_in_file", key not in seen, ValidationSeverity.CRITICAL, f"{label}listed more than once in this file.", "DUPLICATE_INVOICE")
            seen.add(key)
    for name, severity, message, tag, extra in failures[:MAX_REPORTED_FAILURES]:
        check(name, False, severity, message, tag, **extra)
    if len(failures) > MAX_REPORTED_FAILURES:
        check("more_problems", False, ValidationSeverity.WARNING, f"{len(failures) - MAX_REPORTED_FAILURES} more problems in this file.", "MORE_PROBLEMS")
    if not failures:
        check("records", True, ValidationSeverity.INFO, f"All {len(doc.records)} records are complete and add up.")

def validate_invoice(
    extracted: ExtractedInvoice,
    filename: str,
    existing_docs: Optional[List[InvoiceFields]] = None
) -> DocumentValidationReport:
    """
    Executes deterministic mathematical and business validation rules on extracted invoices.
    Flags arithmetic mismatches, missing fields, and anomalies requiring human review.
    """
    rules: List[ValidationRuleResult] = []
    error_tags: List[str] = []

    def check(name: str, passed: bool, severity: ValidationSeverity, message: str, tag: str = "", **extra):
        rules.append(ValidationRuleResult(
            rule_name=name, passed=passed, severity=ValidationSeverity.INFO if passed else severity, message=message, **extra))
        if not passed and tag not in error_tags:
            error_tags.append(tag)

    if extracted.kind == "invoice":
        _check_invoice(extracted, check)
        low = [f for f, score in extracted.confidence_scores.items()
               if score < LOW_CONFIDENCE and getattr(extracted, f, None) is not None]
        if low:
            check("low_confidence", False, ValidationSeverity.WARNING,
                  "Hard to read, please check: " + ", ".join(f.replace("_", " ") for f in low) + ".", "LOW_CONFIDENCE")
    else:
        _check_records(extracted, check)

    if existing_docs is not None:
        candidates = extracted.records if extracted.kind != "invoice" else [extracted]
        found = [message for is_duplicate, message in (detect_duplicate_invoices(c, existing_docs) for c in candidates) if is_duplicate]
        message = found[0] if found else "No other document matches this invoice."
        if len(found) > 1:
            message += f" ({len(found)} duplicates in this file)"
        check("duplicate_invoice", not found, ValidationSeverity.CRITICAL, message, "DUPLICATE_INVOICE")

    # The pattern-matching fallback is much less reliable than the model, so a person must check it
    if extracted.extraction_method == "deterministic_regex_fallback":
        check("ai_extraction_available", False, ValidationSeverity.WARNING,
              "The AI model was unavailable, so basic pattern matching was used. Check every field or reprocess.",
              "AI_EXTRACTION_UNAVAILABLE")

    if any("not read by the AI" in n for n in extracted.notes):
        check("fully_read", False, ValidationSeverity.WARNING, "Part of this file was too long to read.", "PARTIALLY_READ")

    passed_count = sum(1 for r in rules if r.passed)
    failed_count = sum(1 for r in rules if not r.passed)
    critical_failures = sum(1 for r in rules if not r.passed and r.severity == ValidationSeverity.CRITICAL)

    requires_review = critical_failures > 0 or len(error_tags) > 0

    return DocumentValidationReport(
        filename=filename,
        is_valid=critical_failures == 0,
        total_rules=len(rules),
        passed_rules=passed_count,
        failed_rules=failed_count,
        requires_manual_review=requires_review,
        error_tags=error_tags,
        rules=rules
    )

def detect_duplicate_invoices(
    new_doc: InvoiceFields,
    existing_docs: List[InvoiceFields]
) -> Tuple[bool, Optional[str]]:
    """
    Checks if a newly extracted invoice is a duplicate of any existing record.
    Matches (supplier_name + invoice_number) or (supplier_name + date + total_amount).
    """
    if not new_doc.invoice_number and not new_doc.supplier_name:
        return False, None

    new_supp = (new_doc.supplier_name or "").strip().lower()
    new_num = (new_doc.invoice_number or "").strip().lower()

    for idx, ex in enumerate(existing_docs):
        ex_supp = (ex.supplier_name or "").strip().lower()
        ex_num = (ex.invoice_number or "").strip().lower()

        # Exact match on supplier and invoice number
        if new_num and ex_num and new_supp == ex_supp and new_num == ex_num:
            return True, f"Duplicate detected: Matches existing invoice {ex.invoice_number} from vendor '{ex.supplier_name}'"

        # Match on supplier, date, and total amount
        if (
            new_supp
            and ex_supp
            and new_supp == ex_supp
            and new_doc.invoice_date
            and ex.invoice_date
            and new_doc.invoice_date == ex.invoice_date
            and new_doc.total_amount is not None
            and ex.total_amount is not None
            and abs(new_doc.total_amount - ex.total_amount) <= ROUNDING_TOLERANCE
        ):
            return True, f"Duplicate detected: Same supplier '{ex.supplier_name}', date '{ex.invoice_date}', and total amount {ex.total_amount}"

    return False, None

_COMPANY_SUFFIX = re.compile(r"\b(ltd|limited|inc|llc|corp|corporation|co|company|gmbh|plc|pvt|the)\b\.?")

def _same_supplier(a: str, b: str) -> bool:
    """Allows for legal suffixes, punctuation and small typing differences."""
    a, b = (re.sub(r"[^a-z0-9]", "", _COMPANY_SUFFIX.sub("", x.lower())) for x in (a, b))
    return bool(a and b) and (a == b or SequenceMatcher(None, a, b).ratio() >= 0.85)

def _same_text(a: str, b: str) -> bool:
    return a.strip().lower() == b.strip().lower()

def _compare(source: InvoiceFields, target: InvoiceFields, source_name: str, target_name: str) -> RecordMatch:
    """Compares every field both sides have. An invoice only matches when its total does."""
    comparisons = [
        ("total_amount", "Total amount", lambda a, b: abs(a - b) <= ROUNDING_TOLERANCE),
        ("invoice_number", "Invoice number", _same_text),
        ("supplier_name", "Supplier", _same_supplier),
        ("invoice_date", "Date", lambda a, b: (parse_date(a) or a) == (parse_date(b) or b)),
        ("currency", "Currency", _same_text),
        ("tax_amount", "Tax", lambda a, b: abs(a - b) <= ROUNDING_TOLERANCE),
    ]
    matched, problems, checks = {}, [], 0
    for field, label, same in comparisons:
        a, b = getattr(source, field), getattr(target, field)
        if a in (None, "") or b in (None, ""):
            continue
        checks += 1
        if same(a, b):
            matched[field] = a
        else:
            show = (lambda v: f"{v:,.2f}") if isinstance(a, float) else (lambda v: f"'{v}'")
            problems.append(f"{label} mismatch: {source_name} ({show(a)}) vs {target_name} ({show(b)})")
    if "total_amount" not in matched and not any(p.startswith("Total") for p in problems):
        problems.append("The totals could not be compared because one side has none.")
    elif checks < 2:
        problems.append("Only the total could be compared, which is not enough to confirm a match.")
    return RecordMatch(
        invoice_number=source.invoice_number, supplier_name=source.supplier_name,
        source_total=source.total_amount, target_total=target.total_amount,
        status="mismatch" if problems else "matched",
        score=round(len(matched) / checks, 4) if checks else 0.0, discrepancies=problems, matched_fields=matched)

def _find_partner(record: InvoiceFields, others: List[InvoiceFields], used: set) -> Optional[int]:
    free = [i for i in range(len(others)) if i not in used]
    if record.invoice_number:
        for i in free:
            if others[i].invoice_number and _same_text(others[i].invoice_number, record.invoice_number):
                return i
    # Without a shared number, the same supplier and total is the next best evidence
    for i in free:
        o = others[i]
        if (record.invoice_number is None or o.invoice_number is None) and record.supplier_name and o.supplier_name \
                and _same_supplier(record.supplier_name, o.supplier_name) and None not in (record.total_amount, o.total_amount) \
                and abs(record.total_amount - o.total_amount) <= ROUNDING_TOLERANCE:
            return i
    return None

def reconcile_cross_documents(
    source_invoice: ExtractedInvoice,
    target_statement: ExtractedInvoice,
    source_filename: str = "Invoice.pdf",
    target_filename: str = "Statement.xlsx"
) -> CrossDocumentReconciliation:
    """
    Checks two documents against each other. When either side holds several invoices,
    every invoice is looked up on the other side by number, then by supplier and total.
    """
    sources = source_invoice.records or [source_invoice]
    targets = target_statement.records or [target_statement]
    single = len(sources) == len(targets) == 1
    pairs: List[RecordMatch] = []
    used: set = set()
    for source in sources:
        index = 0 if single else _find_partner(source, targets, used)
        if index is None:
            name = source.invoice_number or source.supplier_name or "An invoice"
            pairs.append(RecordMatch(
                invoice_number=source.invoice_number, supplier_name=source.supplier_name, source_total=source.total_amount,
                status="missing_in_target", discrepancies=[f"{name} was not found in {target_filename}."]))
            continue
        used.add(index)
        pairs.append(_compare(source, targets[index], source_filename, target_filename))
    # Checking one invoice against a ledger says nothing about the ledger's other rows
    if len(sources) > 1:
        for index, target in enumerate(targets):
            if index not in used:
                name = target.invoice_number or target.supplier_name or "An invoice"
                pairs.append(RecordMatch(
                    invoice_number=target.invoice_number, supplier_name=target.supplier_name, target_total=target.total_amount,
                    status="missing_in_source", discrepancies=[f"{name} is in {target_filename} but not in {source_filename}."]))

    discrepancies = [d for p in pairs for d in p.discrepancies]
    return CrossDocumentReconciliation(
        source_doc=source_filename,
        target_doc=target_filename,
        is_reconciled=not discrepancies,
        match_score=round(sum(p.score for p in pairs) / len(pairs), 4),
        discrepancies=discrepancies,
        reconciled_fields=pairs[0].matched_fields if len(pairs) == 1 else {},
        records=pairs
    )
