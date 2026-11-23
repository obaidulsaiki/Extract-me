import unittest
import os
import tempfile
from python_service.db.database import (
    init_db,
    save_document_record,
    save_extraction_record,
    save_validation_record,
    get_document_details,
)
from python_service.search.hybrid_search import (
    keyword_search,
    hybrid_search,
)

class TestDatabaseAndSearch(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.temp_dir.name, "test_doc_intelligence.db")
        init_db(self.db_path)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_database_crud(self):
        # 1. Save document
        doc_id = save_document_record(
            filename="aws_invoice_oct.pdf",
            file_type=".pdf",
            file_size=104857,
            status="COMPLETED",
            raw_text="Amazon Web Services invoice for EC2 and S3 hosting",
            total_pages=3,
            db_path=self.db_path
        )
        self.assertTrue(doc_id.startswith("doc_"))

        # 2. Save extraction
        ext_data = {
            "invoice_number": "AWS-2026-991",
            "invoice_date": "2026-10-31",
            "supplier_name": "Amazon Web Services",
            "currency": "USD",
            "subtotal": 500.0,
            "tax_amount": 50.0,
            "total_amount": 550.0,
            "line_items": [{"description": "EC2 Instance", "total_price": 500.0}],
            "confidence_scores": {"total_amount": 0.98},
            "missing_fields": []
        }
        ext_id = save_extraction_record(doc_id, ext_data, db_path=self.db_path)
        self.assertTrue(ext_id.startswith("ext_"))

        # 3. Save validation
        val_data = {
            "is_valid": True,
            "requires_manual_review": False,
            "error_tags": [],
            "rules": [{"rule_name": "arithmetic_check", "passed": True}]
        }
        val_id = save_validation_record(doc_id, val_data, db_path=self.db_path)
        self.assertTrue(val_id.startswith("val_"))

        # 4. Retrieve complete record
        details = get_document_details(doc_id, db_path=self.db_path)
        self.assertIsNotNone(details)
        self.assertEqual(details["filename"], "aws_invoice_oct.pdf")
        self.assertEqual(details["extraction"]["supplier_name"], "Amazon Web Services")
        self.assertEqual(details["extraction"]["total_amount"], 550.0)
        self.assertTrue(details["validation"]["is_valid"])

    def test_keyword_and_hybrid_search(self):
        # Insert 2 test docs
        doc1 = save_document_record(
            filename="google_workspace.pdf",
            file_type=".pdf",
            file_size=50000,
            raw_text="Google Cloud and Google Workspace corporate licenses",
            db_path=self.db_path
        )
        save_extraction_record(doc1, {"supplier_name": "Google LLC", "invoice_number": "GOOG-101", "total_amount": 120.0}, db_path=self.db_path)

        doc2 = save_document_record(
            filename="office_supplies.xlsx",
            file_type=".xlsx",
            file_size=32000,
            raw_text="Stationery, chairs, and monitors from Staples",
            db_path=self.db_path
        )
        save_extraction_record(doc2, {"supplier_name": "Staples", "invoice_number": "STP-502", "total_amount": 890.0}, db_path=self.db_path)

        # Keyword search for Google
        results = keyword_search(query_term="Google", db_path=self.db_path)
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["filename"], "google_workspace.pdf")

        # Hybrid search
        hybrid_res = hybrid_search(query="Staples", db_path=self.db_path)
        self.assertEqual(len(hybrid_res), 1)
        self.assertEqual(hybrid_res[0]["supplier_name"], "Staples")
        self.assertGreater(hybrid_res[0]["search_score"], 0.0)

if __name__ == "__main__":
    unittest.main()
