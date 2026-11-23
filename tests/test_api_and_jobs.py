import unittest
import os
import tempfile
import pymupdf
from python_service.db.database import init_db, save_document_record, get_document_details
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
        init_db(self.db_path)
        init_job_tables(self.db_path)

    def tearDown(self):
        self.temp_dir.cleanup()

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

if __name__ == "__main__":
    unittest.main()
