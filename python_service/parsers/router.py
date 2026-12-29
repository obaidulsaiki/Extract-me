"""Chooses the parser for a file and rejects files nothing could be read from."""
import os
from python_service.parsers.corrupted_handler import validate_file_integrity
from python_service.parsers.ocr_engine import available_engine, extract_image_pages
from python_service.parsers.pdf_parser import extract_pdf
from python_service.parsers.spreadsheet_parser import extract_spreadsheet
from python_service.schemas import DocumentParseResult

IMAGE_TYPES = (".jpg", ".jpeg", ".png", ".tif", ".tiff")
SPREADSHEET_TYPES = (".xlsx", ".xls", ".csv")
SUPPORTED_TYPES = (".pdf", *IMAGE_TYPES, *SPREADSHEET_TYPES)


def parse_file(content: bytes, filename: str, include_tables: bool = False) -> DocumentParseResult:
    ext = os.path.splitext(filename)[1].lower()

    def failed(status: str, error: str) -> DocumentParseResult:
        return DocumentParseResult(filename=filename, file_type=ext, status=status, error=error)

    if ext not in SUPPORTED_TYPES:
        return failed("error", f"Unsupported format: {ext or 'no extension'}")
    is_valid, message = validate_file_integrity(content, filename)
    if not is_valid:
        return failed("corrupted", message)

    if ext == ".pdf":
        result = extract_pdf(content, filename, include_tables=include_tables)
    elif ext in SPREADSHEET_TYPES:
        result = extract_spreadsheet(content, filename)
    else:
        try:
            pages = extract_image_pages(content, filename)
        except Exception as e:
            return failed("corrupted", f"Unreadable image: {e}")
        result = DocumentParseResult(
            filename=filename, file_type=ext, total_pages=len(pages), text_length=sum(len(p.text) for p in pages), pages=pages)

    if result.status == "success" and not any(p.text.strip() for p in result.pages):
        if any(p.is_scanned for p in result.pages) and available_engine() is None:
            return failed("error", "This is a scan and no OCR engine is installed. Install Tesseract, then reprocess.")
        return failed("error", "No readable text was found in this file.")
    return result
