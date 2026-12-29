"""Extraction, reconciliation, search, deployment behaviour added in version 2."""
import io
import os
import unittest
from unittest.mock import patch

import openpyxl
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from python_service.db.database import get_db_connection, get_document_details, save_document_record
from python_service.extraction import extractor, ollama_client
from python_service.extraction.extractor import extract_document, extract_invoice_data
from python_service.extraction.normalize import normalize_date, parse_amount
from python_service.extraction.schemas import ExtractedInvoice, InvoiceRecord, LineItem
from python_service.main import app
from python_service.parsers.ocr_engine import extract_image_pages
from python_service.parsers.router import parse_file
from python_service.queue.job_manager import create_job, get_job_status, resume_interrupted_jobs
from python_service.schemas import PageContent
from python_service.search.hybrid_search import hybrid_search
from python_service.storage import save_upload
from python_service.validation.engine import reconcile_cross_documents, validate_invoice
from tests.test_regressions import INVOICE_TEXT, ApiTestCase, ai_answer, make_pdf


def workbook(rows, title="Ledger"):
    wb = openpyxl.Workbook()
    wb.active.title = title
    for row in rows:
        wb.active.append(row)
    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


LEDGER = workbook([
    ["Accounts payable 2026"],
    ["Invoice No.", "Vendor", "Date", "Amount"],
    ["INV-1", "Nexus Cloud Ltd", "2026-01-15", 330],
    ["INV-7", "Apex", "2026-02-01", "1.250,50"],
    ["Total", None, None, 1580.5],
])


class TestNormalize(unittest.TestCase):
    def test_amounts(self):
        for text, expected in {
            "1.234,56": 1234.56, "1,234.56": 1234.56, "1,250": 1250.0, "12,50": 12.5,
            "(500.00)": -500.0, "$-500.00": -500.0, "1 234,56": 1234.56, "n/a": None,
        }.items():
            self.assertEqual(parse_amount(text), expected, text)

    def test_only_clear_dates_become_iso(self):
        self.assertEqual(normalize_date("15 January 2026"), "2026-01-15")
        self.assertEqual(normalize_date("25/12/2026"), "2026-12-25")
        self.assertEqual(normalize_date("03/04/2026"), "03/04/2026")


class TestGrounding(unittest.TestCase):
    def read(self, **answer):
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer(**answer)):
            return extract_invoice_data(INVOICE_TEXT)

    def test_invented_values_are_dropped(self):
        result = self.read(customer_name="Imaginary Holdings", line_items=[
            {"description": "Hosting", "quantity": 1, "unit_price": 100, "total_price": 100},
            {"description": "Consulting retainer", "quantity": 1, "unit_price": 999, "total_price": 999},
        ])
        self.assertNotEqual(result.customer_name, "Imaginary Holdings")
        self.assertEqual([i.description for i in result.line_items], ["Hosting"])

    def test_invented_total_is_replaced_by_the_printed_one(self):
        result = self.read(total_amount=140)
        self.assertEqual(result.total_amount, 330.0)
        self.assertLess(result.confidence_scores["total_amount"], self.read().confidence_scores["total_amount"])

    def test_tagline_is_not_the_supplier(self):
        text = INVOICE_TEXT.replace("Smart servers", "Smart Hosting Experts")
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer(supplier_name="Smart Hosting Experts")):
            self.assertEqual(extract_invoice_data(text).supplier_name, "Nexus Cloud")

    def test_quantity_taken_from_the_description_is_repaired(self):
        text = "Invoice #: INV-1\nDesk Oak 160    4    489.50    1958.00\nTotal: 1958.00"
        item = {"description": "Desk Oak", "quantity": 160, "unit_price": 489.5, "total_price": 1958}
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer(line_items=[item])):
            self.assertEqual(extract_invoice_data(text).line_items[0].quantity, 4)

    def test_single_printed_amount_is_read_as_the_line_total_when_that_adds_up(self):
        text = "Invoice #: INV-1\nAir filters x 6    90.00\nTotal: 90.00"
        item = {"description": "Air filters x 6", "quantity": 6, "unit_price": 90, "total_price": 540}
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer(line_items=[item], subtotal=None, total_amount=90)):
            line = extract_invoice_data(text).line_items[0]
        self.assertEqual((line.unit_price, line.total_price), (15.0, 90.0))

    def test_no_currency_is_assumed(self):
        with patch.object(extractor, "extract_with_ollama", return_value=ai_answer(currency="USD")):
            self.assertIsNone(extract_invoice_data("Invoice #: INV-1\nTotal: 330.00").currency)


class TestLongDocuments(unittest.TestCase):
    def test_every_part_of_a_long_invoice_is_read(self):
        lines = [f"Item number {i} 1 {i}.00 {i}.00" for i in range(1, 601)]
        text = "Nexus Cloud\nInvoice #: INV-1\n" + "\n".join(lines) + "\nTotal: 180300.00"
        seen = []

        def model(chunk, model):
            seen.append(chunk)
            return {
                "invoice_number": "INV-1" if "INV-1" in chunk else None,
                "total_amount": 180300.0 if "Total:" in chunk else None,
                "line_items": [
                    {"description": f"Item number {n}", "quantity": 1, "unit_price": int(n), "total_price": int(n)}
                    for n in (l.split()[2] for l in chunk.splitlines() if l.startswith("Item"))],
            }

        with patch.object(extractor, "extract_with_ollama", side_effect=model):
            result = extract_invoice_data(text)
        self.assertGreater(len(seen), 1)
        self.assertEqual((result.invoice_number, result.total_amount, len(result.line_items)), ("INV-1", 180300.0, 600))

    def test_cut_off_answers_are_retried_in_smaller_pieces(self):
        def model(chunk, model):
            if len(chunk) > 600:
                raise ollama_client.AnswerTooLong()
            return ai_answer(line_items=[])

        with patch.object(extractor, "extract_with_ollama", side_effect=model):
            result = extract_invoice_data(INVOICE_TEXT + "\nnote" * 200)
        self.assertTrue(result.extraction_method.startswith("ollama"))

    def test_a_pdf_with_several_invoices_is_split(self):
        pages = [
            PageContent(page_number=1, text="Nexus Cloud\nInvoice #: INV-1\nTotal: 100.00"),
            PageContent(page_number=2, text="Terms and conditions"),
            PageContent(page_number=3, text="Apex\nInvoice #: INV-2\nTotal: 200.00"),
        ]
        with patch.object(extractor, "extract_with_ollama", return_value=None):
            result = extract_document(pages)
        self.assertEqual(result.kind, "batch")
        self.assertEqual([(r.invoice_number, r.total_amount, r.source) for r in result.records],
                         [("INV-1", 100.0, "Pages 1-2"), ("INV-2", 200.0, "Page 3")])

    def test_reading_part_of_a_file_is_reported(self):
        pages = [PageContent(page_number=i, text=f"Invoice #: INV-{i}\nTotal: {i}.00") for i in range(1, 6)]
        with patch.object(extractor, "extract_with_ollama", return_value=None), patch.object(extractor, "MAX_AI_CHUNKS", 2):
            report = validate_invoice(extract_document(pages), "x.pdf")
        self.assertIn("PARTIALLY_READ", report.error_tags)


class TestFiles(unittest.TestCase):
    def test_ledger_rows_are_read_exactly_without_ai(self):
        with patch.object(extractor, "extract_with_ollama", side_effect=AssertionError("AI not needed")):
            result = extract_document(parse_file(LEDGER, "ledger.xlsx").pages)
        self.assertEqual(result.kind, "ledger")
        self.assertEqual([(r.invoice_number, r.total_amount) for r in result.records], [("INV-1", 330.0), ("INV-7", 1250.5)])

    def test_every_tiff_page_is_read(self):
        frames = [Image.new("RGB", (300, 100), "white") for _ in range(3)]
        buffer = io.BytesIO()
        frames[0].save(buffer, format="TIFF", save_all=True, append_images=frames[1:])
        self.assertEqual(len(extract_image_pages(buffer.getvalue(), "scan.tiff")), 3)

    def test_scan_without_ocr_fails_with_a_reason(self):
        buffer = io.BytesIO()
        Image.new("RGB", (300, 100), "white").save(buffer, format="PNG")
        with patch("python_service.parsers.router.available_engine", return_value=None), \
                patch("python_service.parsers.ocr_engine.available_engine", return_value=None):
            result = parse_file(buffer.getvalue(), "scan.png")
        self.assertEqual(result.status, "error")
        self.assertIn("no OCR engine", result.error)


class TestReconcile(unittest.TestCase):
    INVOICE = ExtractedInvoice(invoice_number="INV-1", supplier_name="NEXUS CLOUD", invoice_date="2026-01-15", total_amount=330.0)

    def ledger(self, **row):
        base = dict(invoice_number="INV-1", supplier_name="Nexus Cloud Ltd", invoice_date="2026-01-15", total_amount=330.0)
        return ExtractedInvoice(kind="ledger", records=[
            InvoiceRecord(invoice_number="INV-9", supplier_name="Other", total_amount=5.0), InvoiceRecord(**{**base, **row})])

    def test_invoice_is_found_in_the_right_ledger_row(self):
        self.assertTrue(reconcile_cross_documents(self.INVOICE, self.ledger()).is_reconciled)

    def test_problems_are_reported(self):
        for change, message in (({"supplier_name": "Someone Else"}, "Supplier mismatch"), ({"total_amount": 400.0}, "Total amount mismatch"),
                                ({"invoice_number": "INV-2"}, "was not found")):
            result = reconcile_cross_documents(self.INVOICE, self.ledger(**change))
            self.assertFalse(result.is_reconciled)
            self.assertIn(message, result.discrepancies[0])

    def test_total_alone_is_not_a_match(self):
        a, b = ExtractedInvoice(total_amount=5.0), ExtractedInvoice(total_amount=5.0)
        self.assertFalse(reconcile_cross_documents(a, b).is_reconciled)


class TestValidationRules(unittest.TestCase):
    def test_wrong_line_math_and_unclear_date_are_flagged(self):
        report = validate_invoice(ExtractedInvoice(
            invoice_number="1", invoice_date="03/04/2026", supplier_name="S", subtotal=10, tax_amount=0, total_amount=10,
            line_items=[LineItem(description="a", quantity=3, unit_price=100, total_price=10)]), "x.pdf")
        self.assertIn("LINE_ITEM_MATH_MISMATCH", report.error_tags)
        self.assertIn("UNCLEAR_DATE", report.error_tags)


class TestService(ApiTestCase):
    def test_api_key_is_enforced(self):
        with patch.dict(os.environ, {"BACKEND_API_KEY": "test-key"}):
            self.assertEqual(self.client.get("/api/v1/documents").status_code, 401)
            self.assertEqual(self.client.get("/api/v1/documents", headers={"X-API-Key": "test-key"}).status_code, 200)
            self.assertEqual(self.client.get("/api/v1/health").status_code, 200)

    def test_every_data_route_needs_the_key(self):
        open_routes = {"/health", "/api/v1/health", "/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"}
        with patch.dict(os.environ, {"BACKEND_API_KEY": "test-key"}):
            for path, methods in self.client.get("/openapi.json").json()["paths"].items():
                if path in open_routes:
                    continue
                for method in methods:
                    self.assertEqual(self.client.request(method, path).status_code, 401, f"{method} {path}")

    def test_uploads_are_limited(self):
        self.assertEqual(self.client.post("/api/v1/documents/upload", files={"file": ("x.exe", b"MZ")}).status_code, 415)
        with patch("python_service.main.MAX_FILE_SIZE", 10):
            self.assertEqual(self.client.post("/api/v1/documents/upload", files={"file": ("a.pdf", b"%PDF-" + b"0" * 50)}).status_code, 413)

    def test_other_websites_get_no_cors_access(self):
        headers = self.client.get("/api/v1/documents", headers={"Origin": "https://evil.example"}).headers
        self.assertNotIn("access-control-allow-origin", headers)

    def test_interrupted_jobs_resume(self):
        doc_id = save_document_record("a.pdf", ".pdf", 10, status="PROCESSING")
        save_upload(doc_id, make_pdf())
        job_id = create_job(doc_id)
        self.assertEqual(resume_interrupted_jobs(), 1)
        self.finish_job(job_id)
        self.assertEqual(get_document_details(doc_id)["status"], "COMPLETED")

    def finish_job(self, job_id):
        import time
        for _ in range(200):
            if get_job_status(job_id)["status"] in ("COMPLETED", "FAILED"):
                return
            time.sleep(0.05)
        self.fail("job did not finish")

    def test_fields_can_be_cleared_and_approved(self):
        doc_id = self.upload()
        self.client.put(f"/api/v1/documents/{doc_id}/correct", json={"total_amount": None})
        doc = get_document_details(doc_id)
        self.assertIsNone(doc["extraction"]["total_amount"])
        self.assertEqual(doc["status"], "REVIEW_REQUIRED")
        self.assertEqual(doc["extraction"]["customer_name"], "Acme")

        self.client.post(f"/api/v1/documents/{doc_id}/approve", json={"approved_by": "Sam"})
        doc = get_document_details(doc_id)
        self.assertEqual(doc["status"], "COMPLETED")
        self.assertEqual((doc["audit_logs"][0]["action"], doc["audit_logs"][0]["performed_by"]), ("APPROVAL", "Sam"))

    def test_original_file_and_list_filter(self):
        pdf = make_pdf()
        doc_id = self.upload(data=pdf)
        response = self.client.get(f"/api/v1/documents/{doc_id}/file")
        self.assertEqual((response.content, response.headers["content-type"]), (pdf, "application/pdf"))
        self.assertEqual(self.client.get("/api/v1/documents", params={"supplier": "nobody"}).json()["total"], 0)
        self.assertNotIn("raw_text", self.client.get("/api/v1/documents").json()["documents"][0])

    def test_csv_export_defuses_formulas(self):
        self.ai.return_value = ai_answer(supplier_name=None)
        doc_id = self.upload()
        self.client.put(f"/api/v1/documents/{doc_id}/correct", json={"supplier_name": "=HYPERLINK(1)"})
        self.assertIn("'=HYPERLINK(1)", self.client.get("/api/v1/export.csv").text)

    def test_plain_language_search(self):
        self.upload()
        self.assertEqual([r["filename"] for r in hybrid_search("find bills for storing and hosted things")], ["invoice.pdf"])
        self.assertEqual(hybrid_search("zebra"), [])

    def test_ledger_rows_count_as_duplicates_of_other_ledgers(self):
        self.upload("a.xlsx", LEDGER)
        self.assertIn("DUPLICATE_INVOICE", get_document_details(self.upload("b.xlsx", LEDGER))["validation"]["error_tags"])

    def test_old_databases_are_upgraded(self):
        conn = get_db_connection()
        with conn:
            for column in ("extraction_method", "kind", "records_json", "notes_json"):
                conn.execute(f"ALTER TABLE document_extractions DROP COLUMN {column}")
        conn.close()
        from python_service.db.database import init_db
        init_db()
        self.assertEqual(get_document_details(self.upload())["extraction"]["kind"], "invoice")


if __name__ == "__main__":
    unittest.main()
