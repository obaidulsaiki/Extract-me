import unittest
import os
import io
import tempfile
from unittest.mock import patch
import pymupdf
from fastapi.testclient import TestClient
from python_service.main import app
from python_service.db.database import (
    init_db,
    save_document_record,
    save_extraction_record,
    save_validation_record,
    get_document_details
)
from python_service.queue.job_manager import (
    init_job_tables,
    create_job,
    get_job_status,
    process_document_job_sync
)

class TestApiAndJobManager(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.temp_dir.name, "test_jobs.db")
        # Keep API calls away from the real database
        env = patch.dict(os.environ, {"DATABASE_PATH": self.db_path})
        env.start()
        self.addCleanup(env.stop)
        init_db(self.db_path)
        init_job_tables(self.db_path)
        self.client = TestClient(app)

    def tearDown(self):
        self.temp_dir.cleanup()

    def test_health_endpoints(self):
        res1 = self.client.get("/health")
        self.assertEqual(res1.status_code, 200)
        self.assertEqual(res1.json()["status"], "ok")

        res2 = self.client.get("/api/v1/health")
        self.assertEqual(res2.status_code, 200)
        self.assertEqual(res2.json()["status"], "ok")

    def test_job_processing_lifecycle(self):
        # 1. Create digital PDF in memory
        doc = pymupdf.open()
        p = doc.new_page()
        p.insert_text((50, 72), "INVOICE #INV-ASYNC-777\nDate: 2026-11-23\nSupplier: Async Tech Services\nTotal: $950.00")
        pdf_bytes = doc.tobytes()
        doc.close()

        # 2. Save document & job
        doc_id = save_document_record("test_async.pdf", ".pdf", len(pdf_bytes), status="QUEUED", db_path=self.db_path)
        job_id = create_job(doc_id, db_path=self.db_path)

        # 3. Execute sync processing cycle
        process_document_job_sync(job_id, doc_id, "test_async.pdf", pdf_bytes, db_path=self.db_path)

        # 4. Verify job completed
        job_info = get_job_status(job_id, db_path=self.db_path)
        self.assertEqual(job_info["status"], "COMPLETED")
        self.assertEqual(job_info["progress"], 1.0)

        # 5. Verify document was extracted and saved
        doc_details = get_document_details(doc_id, db_path=self.db_path)
        self.assertIn(doc_details["status"], ["COMPLETED", "REVIEW_REQUIRED"])
        self.assertIsNotNone(doc_details["extraction"])
        self.assertEqual(doc_details["extraction"]["invoice_number"], "INV-ASYNC-777")
        self.assertEqual(doc_details["extraction"]["total_amount"], 950.0)
        self.assertIsNotNone(doc_details["validation"])

    def test_manual_correction_api(self):
        doc_id = save_document_record("test_corr.pdf", ".pdf", 500, status="REVIEW_REQUIRED")
        save_extraction_record(doc_id, {
            "invoice_number": "INV-ORIG-001",
            "invoice_date": "2026-01-01",
            "supplier_name": "Original Supplier",
            "total_amount": 100.0,
            "currency": "USD"
        })
        save_validation_record(doc_id, {"is_valid": False, "requires_manual_review": True})

        # Submit manual correction via API
        payload = {
            "invoice_number": "INV-CORRECTED-999",
            "total_amount": 120.0,
            "corrected_by": "qa_auditor"
        }
        res = self.client.put(f"/api/v1/documents/{doc_id}/correct", json=payload)
        self.assertEqual(res.status_code, 200)

        updated = get_document_details(doc_id)
        self.assertEqual(updated["extraction"]["invoice_number"], "INV-CORRECTED-999")
        self.assertEqual(updated["extraction"]["total_amount"], 120.0)
        self.assertTrue(len(updated.get("audit_logs", [])) >= 2)
        self.assertEqual(updated["audit_logs"][0]["performed_by"], "qa_auditor")
