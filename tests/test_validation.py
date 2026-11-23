import unittest
from python_service.extraction.schemas import ExtractedInvoice, LineItem
from python_service.validation.engine import (
    validate_invoice,
    detect_duplicate_invoices,
    reconcile_cross_documents,
)
from python_service.validation.schemas import ValidationSeverity

class TestValidationEngine(unittest.TestCase):

    def test_arithmetic_validation_pass(self):
        doc = ExtractedInvoice(
            invoice_number="INV-2026-001",
            invoice_date="2026-11-23",
            supplier_name="Global Tech Corp",
            currency="USD",
            subtotal=1000.0000,
            tax_amount=100.0000,
            total_amount=1100.0000,
            line_items=[
                LineItem(description="Cloud Hosting", quantity=1, unit_price=1000.0, total_price=1000.0)
            ]
        )

        report = validate_invoice(doc, "valid_invoice.pdf")
        self.assertTrue(report.is_valid)
        self.assertFalse(report.requires_manual_review)
        self.assertEqual(len(report.error_tags), 0)

    def test_arithmetic_mismatch_flagged(self):
        # Calculation mismatch: 1000 + 100 != 1250
        doc = ExtractedInvoice(
            invoice_number="INV-ERR-002",
            invoice_date="2026-11-23",
            supplier_name="Acme Inc",
            currency="USD",
            subtotal=1000.0000,
            tax_amount=100.0000,
            total_amount=1250.0000
        )

        report = validate_invoice(doc, "bad_math.pdf")
        self.assertFalse(report.is_valid)
        self.assertTrue(report.requires_manual_review)
        self.assertIn("CALCULATION_MISMATCH_TOTAL", report.error_tags)

    def test_line_items_sum_mismatch(self):
        doc = ExtractedInvoice(
            invoice_number="INV-LI-003",
            invoice_date="2026-11-23",
            supplier_name="Hardware Direct",
            currency="USD",
            subtotal=500.0000,
            tax_amount=50.0000,
            total_amount=550.0000,
            line_items=[
                LineItem(description="Keyboard", quantity=1, unit_price=50.0, total_price=50.0),
                LineItem(description="Monitor", quantity=1, unit_price=200.0, total_price=200.0)
                # sum is 250, but subtotal is 500
            ]
        )

        report = validate_invoice(doc, "mismatched_lines.pdf")
        self.assertIn("LINE_ITEMS_SUBTOTAL_MISMATCH", report.error_tags)

    def test_missing_mandatory_fields(self):
        doc = ExtractedInvoice(
            invoice_number=None,
            invoice_date="2026-11-23",
            supplier_name=None,
            currency="USD",
            subtotal=100.0000,
            tax_amount=10.0000,
            total_amount=110.0000
        )

        report = validate_invoice(doc, "incomplete.pdf")
        self.assertFalse(report.is_valid)
        self.assertTrue(report.requires_manual_review)
        self.assertIn("MISSING_INVOICE_NUMBER", report.error_tags)
        self.assertIn("MISSING_SUPPLIER_NAME", report.error_tags)

    def test_duplicate_detection(self):
        existing = [
            ExtractedInvoice(
                invoice_number="INV-DUPE-100",
                supplier_name="Apex Logistics",
                invoice_date="2026-10-01",
                total_amount=850.0000
            )
        ]

        dupe = ExtractedInvoice(
            invoice_number="INV-DUPE-100",
            supplier_name="Apex Logistics",
            invoice_date="2026-10-01",
            total_amount=850.0000
        )

        is_dupe, msg = detect_duplicate_invoices(dupe, existing)
        self.assertTrue(is_dupe)
        self.assertIn("Duplicate detected", msg)

        unique = ExtractedInvoice(
            invoice_number="INV-UNIQUE-200",
            supplier_name="Apex Logistics",
            invoice_date="2026-10-02",
            total_amount=320.0000
        )
        is_dupe_unique, _ = detect_duplicate_invoices(unique, existing)
        self.assertFalse(is_dupe_unique)

    def test_cross_document_reconciliation(self):
        pdf_inv = ExtractedInvoice(
            invoice_number="INV-REC-500",
            supplier_name="Nordic Freight",
            invoice_date="2026-11-15",
            total_amount=4200.0000
        )

        excel_register = ExtractedInvoice(
            invoice_number="INV-REC-500",
            supplier_name="Nordic Freight",
            invoice_date="2026-11-15",
            total_amount=4200.0000
        )

        recon = reconcile_cross_documents(pdf_inv, excel_register, "Invoice.pdf", "Register.xlsx")
        self.assertTrue(recon.is_reconciled)
        self.assertEqual(recon.match_score, 1.0000)
        self.assertEqual(len(recon.discrepancies), 0)

        # Reconcile with mismatch in amount
        mismatch_register = ExtractedInvoice(
            invoice_number="INV-REC-500",
            supplier_name="Nordic Freight",
            invoice_date="2026-11-15",
            total_amount=3900.0000
        )
        bad_recon = reconcile_cross_documents(pdf_inv, mismatch_register, "Invoice.pdf", "Register.xlsx")
        self.assertFalse(bad_recon.is_reconciled)
        self.assertIn("Total amount mismatch", bad_recon.discrepancies[0])

if __name__ == "__main__":
    unittest.main()
