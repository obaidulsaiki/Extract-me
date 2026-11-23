import unittest
import io
from PIL import Image, ImageDraw
import pymupdf
import openpyxl
from python_service.parsers.pdf_parser import extract_pdf
from python_service.parsers.ocr_engine import extract_image_text
from python_service.parsers.spreadsheet_parser import extract_spreadsheet
from python_service.parsers.corrupted_handler import validate_file_integrity

class TestDocumentIngestion(unittest.TestCase):

    def test_pdf_digital_extraction(self):
        """Test digital PDF text and table block parsing."""
        doc = pymupdf.open()
        page1 = doc.new_page()
        page1.insert_text((50, 72), "INVOICE #INV-2026-001\nSupplier: Apex Global Supplies\nTotal: $1,250.00")
        page2 = doc.new_page()
        page2.insert_text((50, 72), "Payment Terms: Net 30 Days\nThank you for your business.")
        pdf_bytes = doc.tobytes()
        doc.close()

        result = extract_pdf(pdf_bytes, "invoice_test.pdf")
        self.assertEqual(result.status, "success")
        self.assertEqual(result.total_pages, 2)
        self.assertIn("INV-2026-001", result.pages[0].text)
        self.assertIn("Net 30 Days", result.pages[1].text)
        self.assertFalse(result.pages[0].is_scanned)

    def test_image_extraction(self):
        """Test image parsing and preprocessing pipeline."""
        img = Image.new("RGB", (400, 100), color=(255, 255, 255))
        draw = ImageDraw.Draw(img)
        draw.text((10, 30), "RECEIPT #9921", fill=(0, 0, 0))
        img_buffer = io.BytesIO()
        img.save(img_buffer, format="PNG")
        png_bytes = img_buffer.getvalue()

        page = extract_image_text(png_bytes, "receipt.png")
        self.assertTrue(page.is_scanned)
        self.assertGreater(page.confidence, 0.0)

    def test_excel_multi_sheet_extraction(self):
        """Test multi-sheet Excel extraction preserving headers and rows."""
        wb = openpyxl.Workbook()
        ws1 = wb.active
        ws1.title = "Summary"
        ws1.append(["InvoiceNumber", "Vendor", "TotalAmount"])
        ws1.append(["INV-100", "Acme Corp", 540.50])

        ws2 = wb.create_sheet(title="LineItems")
        ws2.append(["ItemDescription", "Quantity", "UnitPrice"])
        ws2.append(["Server Rack", 2, 270.25])

        wb_buffer = io.BytesIO()
        wb.save(wb_buffer)
        xlsx_bytes = wb_buffer.getvalue()

        result = extract_spreadsheet(xlsx_bytes, "financials.xlsx")
        self.assertEqual(result.status, "success")
        self.assertEqual(result.total_pages, 2)
        self.assertEqual(result.pages[0].tables[0].sheet_or_page, "Summary")
        self.assertEqual(result.pages[0].tables[0].headers, ["InvoiceNumber", "Vendor", "TotalAmount"])
        self.assertEqual(result.pages[1].tables[0].sheet_or_page, "LineItems")
        self.assertEqual(result.pages[1].tables[0].headers, ["ItemDescription", "Quantity", "UnitPrice"])

    def test_csv_delimiters(self):
        """Test CSV extraction with auto-detection of semicolon delimiter."""
        csv_text = "Date;Supplier;Currency;Total\n2026-11-23;Nordic Logistics;EUR;4300.00\n2026-11-24;Nordic Logistics;EUR;1200.00"
        csv_bytes = csv_text.encode("utf-8")

        result = extract_spreadsheet(csv_bytes, "expenses.csv")
        self.assertEqual(result.status, "success")
        self.assertEqual(result.total_pages, 1)
        table = result.pages[0].tables[0]
        self.assertEqual(table.headers, ["Date", "Supplier", "Currency", "Total"])
        self.assertEqual(table.row_count, 2)

    def test_corrupted_file_rejection(self):
        """Test file corruption and invalid signature detection."""
        fake_pdf = b"This is plain text pretending to be a PDF"
        is_valid, err = validate_file_integrity(fake_pdf, "fake.pdf")
        self.assertFalse(is_valid)
        self.assertIn("File signature mismatch", err)

        empty_bytes = b""
        is_valid_empty, err_empty = validate_file_integrity(empty_bytes, "empty.pdf")
        self.assertFalse(is_valid_empty)
        self.assertIn("empty", err_empty)

if __name__ == "__main__":
    unittest.main()
