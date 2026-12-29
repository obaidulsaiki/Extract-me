"""One group of tests per bug found in the December 2026 audit."""
import os
import shutil
import subprocess
import tempfile
import time
import unittest
from unittest.mock import patch

import pymupdf
import requests
from fastapi.testclient import TestClient

from python_service.db.database import init_db, get_document_details, save_document_record, save_extraction_record
from python_service.extraction import extractor, ollama_client
from python_service.main import app
from python_service.queue.job_manager import init_job_tables
from python_service.search.hybrid_search import keyword_search

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def ai_answer(**overrides):
    answer = {
        "invoice_number": "INV-1", "invoice_date": "2026-01-15", "supplier_name": "Nexus Cloud",
        "customer_name": "Acme", "currency": "USD", "subtotal": 300.0, "tax_amount": 30.0, "total_amount": 330.0,
        "line_items": [
            {"description": "Hosting", "quantity": 1, "unit_price": 100.0, "total_price": 100.0},
            {"description": "Storage", "quantity": 2, "unit_price": 100.0, "total_price": 200.0},
        ],
    }
    answer.update(overrides)
    return answer


INVOICE_TEXT = (
    "Nexus Cloud\nSmart servers\nInvoice #: INV-1 INV-2\nDate: 2026-01-15\nBill to: Acme\n"
    "Hosting 1 100.00 100.00\nStorage 2 100.00 200.00\nSubtotal: 300.00\nTax: 30.00\nTotal: 330.00\nPartner: Other Cloud"
)


def make_pdf(text=INVOICE_TEXT):
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


class ApiTestCase(unittest.TestCase):
    """Runs the API against a throwaway database with a stubbed AI model."""

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        self.addCleanup(self.temp_dir.cleanup)
        env = patch.dict(os.environ, {"DATABASE_PATH": os.path.join(self.temp_dir.name, "test.db")})
        env.start()
        self.addCleanup(env.stop)
        init_db()
        init_job_tables()
        self.client = TestClient(app)
        ai = patch.object(extractor, "extract_with_ollama", return_value=ai_answer())
        self.ai = ai.start()
        self.addCleanup(ai.stop)

    def finish(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        deadline = time.time() + 20
        while time.time() < deadline:
            job = self.client.get(f"/api/v1/jobs/{body['job_id']}").json()
            if job["status"] in ("COMPLETED", "FAILED"):
                return job
            time.sleep(0.05)
        self.fail("job did not finish")

    def upload(self, name="invoice.pdf", data=None):
        response = self.client.post("/api/v1/documents/upload", files={"file": (name, data or make_pdf())})
        self.finish(response)
        return response.json()["document_id"]


class TestLineItems(unittest.TestCase):
    def test_each_ai_line_item_is_kept_once(self):
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer()):
            result = extractor.extract_invoice_data(INVOICE_TEXT)
        self.assertEqual([i.description for i in result.line_items], ["Hosting", "Storage"])


class TestLaunchScript(unittest.TestCase):
    SCRIPT = os.path.join(ROOT, "scripts", "dev.ps1")

    def test_script_is_ascii(self):
        # Windows PowerShell 5.1 misreads UTF-8 without a BOM, which broke the script
        with open(self.SCRIPT, "rb") as f:
            self.assertTrue(f.read().isascii())

    @unittest.skipUnless(shutil.which("powershell"), "needs Windows PowerShell")
    def test_script_parses(self):
        command = (
            "$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile("
            f"'{self.SCRIPT}',[ref]$null,[ref]$e);$e.Count"
        )
        out = subprocess.run(["powershell", "-NoProfile", "-Command", command], capture_output=True, text=True, timeout=60)
        self.assertEqual(out.stdout.strip(), "0")


class TestColdStart(ApiTestCase):
    def test_timeout_covers_a_slow_model_load(self):
        with patch.object(ollama_client.requests, "post", side_effect=requests.ConnectionError) as post:
            ollama_client.extract_with_ollama("text")
        self.assertGreaterEqual(post.call_args.kwargs["timeout"][1], 120)

    def test_model_is_loaded_when_the_service_starts(self):
        with patch("python_service.main.warm_up_model") as warm_up:
            with TestClient(app):
                pass
        warm_up.assert_called_once()

    def test_regex_fallback_is_flagged_for_review(self):
        self.ai.return_value = None
        doc = get_document_details(self.upload())
        self.assertEqual(doc["status"], "REVIEW_REQUIRED")
        self.assertIn("AI_EXTRACTION_UNAVAILABLE", doc["validation"]["error_tags"])


class TestReprocess(ApiTestCase):
    def test_new_results_replace_the_old_ones(self):
        doc_id = self.upload()
        self.client.put(f"/api/v1/documents/{doc_id}/correct", json={"supplier_name": "Typed By Hand"})
        self.ai.return_value = ai_answer(supplier_name="Other Cloud")
        self.finish(self.client.post(f"/api/v1/documents/{doc_id}/reprocess"))

        doc = get_document_details(doc_id)
        self.assertEqual(doc["extraction"]["supplier_name"], "Other Cloud")
        self.assertEqual(len(keyword_search(query_term="invoice.pdf")), 1)
        replaced = [a for a in doc["audit_logs"] if a["action"] == "REPROCESS"]
        self.assertEqual([(a["field_name"], a["old_value"]) for a in replaced], [("supplier_name", "Typed By Hand")])

    def test_failed_document_can_be_reprocessed(self):
        self.ai.side_effect = RuntimeError("temporary problem")
        doc_id = self.upload()
        self.assertEqual(get_document_details(doc_id)["status"], "FAILED")

        self.ai.side_effect = None
        self.finish(self.client.post(f"/api/v1/documents/{doc_id}/reprocess"))
        doc = get_document_details(doc_id)
        self.assertEqual(doc["status"], "COMPLETED")
        self.assertIsNone(doc["error_message"])

    def test_document_without_a_kept_file_uses_its_saved_text(self):
        doc_id = save_document_record("old.pdf", ".pdf", 10, raw_text=INVOICE_TEXT)
        self.finish(self.client.post(f"/api/v1/documents/{doc_id}/reprocess"))
        self.assertEqual(get_document_details(doc_id)["extraction"]["invoice_number"], "INV-1")

    def test_delete_removes_the_kept_file(self):
        doc_id = self.upload()
        folder = os.path.join(self.temp_dir.name, "uploads")
        self.assertEqual(len(os.listdir(folder)), 1)
        self.client.delete(f"/api/v1/documents/{doc_id}")
        self.assertEqual(os.listdir(folder), [])


class TestDuplicates(ApiTestCase):
    def test_second_copy_is_flagged(self):
        first, second = self.upload("a.pdf"), self.upload("b.pdf")
        self.assertEqual(get_document_details(first)["status"], "COMPLETED")
        doc = get_document_details(second)
        self.assertEqual(doc["status"], "REVIEW_REQUIRED")
        self.assertIn("DUPLICATE_INVOICE", doc["validation"]["error_tags"])

    def test_flag_survives_an_unrelated_correction(self):
        self.upload("a.pdf")
        second = self.upload("b.pdf")
        self.client.put(f"/api/v1/documents/{second}/correct", json={"customer_name": "Acme Ltd"})
        self.assertEqual(get_document_details(second)["status"], "REVIEW_REQUIRED")

    def test_different_invoice_is_not_flagged(self):
        self.upload("a.pdf")
        self.ai.return_value = ai_answer(invoice_number="INV-2", supplier_name="Other Cloud")
        self.assertEqual(get_document_details(self.upload("b.pdf"))["status"], "COMPLETED")

    def test_ledger_listing_an_invoice_is_not_a_duplicate_of_it(self):
        ledger = save_document_record("ledger.xlsx", ".xlsx", 10)
        save_extraction_record(ledger, ai_answer())
        self.assertEqual(get_document_details(self.upload("a.pdf"))["status"], "COMPLETED")


if __name__ == "__main__":
    unittest.main()
