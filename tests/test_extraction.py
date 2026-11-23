import unittest
from python_service.extraction.schemas import ExtractedInvoice, LineItem
from python_service.extraction.extractor import fallback_rule_extractor, clean_amount, extract_invoice_data

class TestInformationExtraction(unittest.TestCase):

    def test_clean_amount(self):
        self.assertEqual(clean_amount("$1,250.50"), 1250.5000)
        self.assertEqual(clean_amount("€ 450.00"), 450.0000)
        self.assertEqual(clean_amount("99.99"), 99.9900)
        self.assertIsNone(clean_amount(""))
        self.assertIsNone(clean_amount(None))

    def test_deterministic_rule_extractor(self):
        sample_invoice_text = """
        INVOICE
        Invoice Number: INV-98421-B
        Date: 2026-11-20
        Supplier: Acme Logistics Ltd.
        Bill To: TechCorp Solutions

        Description          Qty   Unit Price   Total
        Consulting Services   10    $100.00     $1,000.00
        Software License       1    $250.00       $250.00

        Subtotal: $1,250.00
        Tax (10%): $125.00
        Total: $1,375.00
        """

        result = fallback_rule_extractor(sample_invoice_text)
        self.assertEqual(result.invoice_number, "INV-98421-B")
        self.assertEqual(result.invoice_date, "2026-11-20")
        self.assertIn("Acme Logistics", result.supplier_name)
        self.assertEqual(result.currency, "USD")
        self.assertEqual(result.subtotal, 1250.0000)
        self.assertEqual(result.tax_amount, 125.0000)
        self.assertEqual(result.total_amount, 1375.0000)
        self.assertEqual(len(result.missing_fields), 0)
        self.assertEqual(result.confidence_scores.get("total_amount"), 0.8800)

    def test_missing_fields_detection_without_hallucination(self):
        # Incomplete receipt with only date and total
        incomplete_receipt = """
        Receipt
        Date: 2026-10-15
        Grand Total: $45.00
        """

        result = fallback_rule_extractor(incomplete_receipt)
        self.assertIsNone(result.invoice_number)
        self.assertIsNone(result.supplier_name)
        self.assertEqual(result.total_amount, 45.0000)
        self.assertIn("invoice_number", result.missing_fields)
        self.assertIn("supplier_name", result.missing_fields)
        self.assertEqual(result.confidence_scores.get("invoice_number"), 0.0000)

if __name__ == "__main__":
    unittest.main()
