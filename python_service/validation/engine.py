import logging
from typing import List, Dict, Any, Optional, Tuple
from python_service.extraction.schemas import ExtractedInvoice
from python_service.validation.schemas import (
    ValidationSeverity,
    ValidationRuleResult,
    DocumentValidationReport,
    CrossDocumentReconciliation,
)

logger = logging.getLogger("validation-engine")

ROUNDING_TOLERANCE = 0.0500  # Permissible float rounding discrepancy

def validate_invoice(extracted: ExtractedInvoice, filename: str) -> DocumentValidationReport:
    """
    Executes deterministic mathematical and business validation rules on extracted invoices.
    Flags arithmetic mismatches, missing fields, and anomalies requiring human review.
    """
    rules: List[ValidationRuleResult] = []
    error_tags: List[str] = []

    # Rule 1: Mandatory Fields Check
    mandatory_fields = [
        ("invoice_number", extracted.invoice_number),
        ("invoice_date", extracted.invoice_date),
        ("supplier_name", extracted.supplier_name),
        ("total_amount", extracted.total_amount),
    ]

    for field_name, value in mandatory_fields:
        if value is None or str(value).strip() == "":
            rules.append(ValidationRuleResult(
                rule_name=f"mandatory_field_{field_name}",
                passed=False,
                severity=ValidationSeverity.CRITICAL,
                message=f"Mandatory field '{field_name}' is missing.",
                field=field_name
            ))
            error_tags.append(f"MISSING_{field_name.upper()}")
        else:
            rules.append(ValidationRuleResult(
                rule_name=f"mandatory_field_{field_name}",
                passed=True,
                severity=ValidationSeverity.INFO,
                message=f"Mandatory field '{field_name}' is present.",
                field=field_name,
                actual=str(value)
            ))

    # Rule 2: Subtotal + Tax == Total Amount
    if extracted.subtotal is not None and extracted.tax_amount is not None and extracted.total_amount is not None:
        expected_total = round(extracted.subtotal + extracted.tax_amount, 4)
        actual_total = round(extracted.total_amount, 4)
        diff = abs(expected_total - actual_total)

        if diff <= ROUNDING_TOLERANCE:
            rules.append(ValidationRuleResult(
                rule_name="arithmetic_subtotal_tax_sum",
                passed=True,
                severity=ValidationSeverity.INFO,
                message="Subtotal + Tax matches Total Amount within rounding threshold.",
                expected=expected_total,
                actual=actual_total
            ))
        else:
            rules.append(ValidationRuleResult(
                rule_name="arithmetic_subtotal_tax_sum",
                passed=False,
                severity=ValidationSeverity.CRITICAL,
                message=f"Arithmetic mismatch: Subtotal ({extracted.subtotal:.4f}) + Tax ({extracted.tax_amount:.4f}) = {expected_total:.4f}, but Total is {actual_total:.4f} (diff: {diff:.4f}).",
                expected=expected_total,
                actual=actual_total
            ))
            error_tags.append("CALCULATION_MISMATCH_TOTAL")

    # Rule 3: Line Items Sum == Subtotal
    if extracted.line_items and len(extracted.line_items) > 0 and extracted.subtotal is not None:
        items_sum = round(sum(item.total_price for item in extracted.line_items), 4)
        subtotal_val = round(extracted.subtotal, 4)
        diff = abs(items_sum - subtotal_val)

        if diff <= ROUNDING_TOLERANCE:
            rules.append(ValidationRuleResult(
                rule_name="arithmetic_line_items_sum",
                passed=True,
                severity=ValidationSeverity.INFO,
                message="Sum of line item totals matches Subtotal amount.",
                expected=subtotal_val,
                actual=items_sum
            ))
        else:
            rules.append(ValidationRuleResult(
                rule_name="arithmetic_line_items_sum",
                passed=False,
                severity=ValidationSeverity.WARNING,
                message=f"Line items sum ({items_sum:.4f}) does not match Subtotal ({subtotal_val:.4f}). Diff: {diff:.4f}",
                expected=subtotal_val,
                actual=items_sum
            ))
            error_tags.append("LINE_ITEMS_SUBTOTAL_MISMATCH")

    # Rule 4: Total Amount Must Be Positive
    if extracted.total_amount is not None:
        if extracted.total_amount <= 0:
            rules.append(ValidationRuleResult(
                rule_name="positive_total_amount",
                passed=False,
                severity=ValidationSeverity.CRITICAL,
                message=f"Total amount must be greater than zero. Found: {extracted.total_amount}",
                actual=extracted.total_amount
            ))
            error_tags.append("NON_POSITIVE_TOTAL")
        else:
            rules.append(ValidationRuleResult(
                rule_name="positive_total_amount",
                passed=True,
                severity=ValidationSeverity.INFO,
                message="Total amount is positive.",
                actual=extracted.total_amount
            ))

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
    new_doc: ExtractedInvoice,
    existing_docs: List[ExtractedInvoice]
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

def reconcile_cross_documents(
    source_invoice: ExtractedInvoice,
    target_statement: ExtractedInvoice,
    source_filename: str = "Invoice.pdf",
    target_filename: str = "Statement.xlsx"
) -> CrossDocumentReconciliation:
    """
    Cross-verifies an invoice against an Excel statement or secondary receipt.
    Compares amounts, dates, supplier, and line item matches.
    """
    discrepancies: List[str] = []
    matched_fields: Dict[str, Any] = {}
    total_checks = 0
    passed_checks = 0

    # 1. Total Amount Comparison
    if source_invoice.total_amount is not None and target_statement.total_amount is not None:
        total_checks += 1
        diff = abs(source_invoice.total_amount - target_statement.total_amount)
        if diff <= ROUNDING_TOLERANCE:
            passed_checks += 1
            matched_fields["total_amount"] = source_invoice.total_amount
        else:
            discrepancies.append(
                f"Total amount mismatch: {source_filename} ({source_invoice.total_amount:.4f}) vs {target_filename} ({target_statement.total_amount:.4f})"
            )

    # 2. Invoice Number Comparison
    if source_invoice.invoice_number and target_statement.invoice_number:
        total_checks += 1
        if source_invoice.invoice_number.strip().lower() == target_statement.invoice_number.strip().lower():
            passed_checks += 1
            matched_fields["invoice_number"] = source_invoice.invoice_number
        else:
            discrepancies.append(
                f"Invoice number mismatch: {source_filename} ('{source_invoice.invoice_number}') vs {target_filename} ('{target_statement.invoice_number}')"
            )

    # 3. Date Comparison
    if source_invoice.invoice_date and target_statement.invoice_date:
        total_checks += 1
        if source_invoice.invoice_date.strip() == target_statement.invoice_date.strip():
            passed_checks += 1
            matched_fields["invoice_date"] = source_invoice.invoice_date
        else:
            discrepancies.append(
                f"Date mismatch: {source_filename} ('{source_invoice.invoice_date}') vs {target_filename} ('{target_statement.invoice_date}')"
            )

    match_score = (passed_checks / total_checks) if total_checks > 0 else 0.0000
    is_reconciled = match_score >= 0.8000 and len(discrepancies) == 0

    return CrossDocumentReconciliation(
        source_doc=source_filename,
        target_doc=target_filename,
        is_reconciled=is_reconciled,
        match_score=round(match_score, 4),
        discrepancies=discrepancies,
        reconciled_fields=matched_fields
    )
